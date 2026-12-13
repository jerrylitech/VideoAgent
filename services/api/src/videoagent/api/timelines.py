from pathlib import Path
from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from videoagent.api.dependencies import get_current_user, get_session, get_settings
from videoagent.config import Settings
from videoagent.errors import AppError
from videoagent.models import (
    Asset,
    ProjectTimeline,
    Shot,
    Storyboard,
    TimelineComment,
    TimelineManifestRecord,
    TimelineReviewState,
    User,
    utcnow,
)
from videoagent.schemas import (
    TimelineCommentCreate,
    TimelineCommentRead,
    TimelineCommentUpdate,
    TimelinePublishRead,
    TimelinePublishRequest,
    TimelineRead,
    TimelineRenderRead,
    TimelineReviewStateRead,
    TimelineReviewStateUpdate,
    TimelineUpdate,
)
from videoagent.services.media import asset_file, asset_read, create_share
from videoagent.services.storyboards import load_storyboard, owned_project_or_404
from videoagent.services.timeline_compile import (
    TimelineManifest,
    compile_timeline_manifest,
    manifest_diff,
)
from videoagent.services.timeline_ir import (
    AssetSource,
    GeneratedSource,
    TimelineSpec,
    legacy_timeline_from_shots,
)
from videoagent.services.timeline_preview import create_timeline_preview
from videoagent.services.timeline_render import render_project_timeline
from videoagent.services.timeline_review import TimelineReview, review_timeline_asset
from videoagent.services.youtube_publish import publish_to_youtube

router = APIRouter(prefix="/projects/{project_id}", tags=["timeline"])


def _timeline_read(timeline: ProjectTimeline) -> TimelineRead:
    return TimelineRead(
        project_id=timeline.project_id,
        version=timeline.version,
        checksum=timeline.checksum,
        spec=TimelineSpec.model_validate(timeline.spec),
        updated_at=timeline.updated_at,
    )


async def _validate_sources(
    session: AsyncSession,
    *,
    project_id: UUID,
    spec: TimelineSpec,
) -> None:
    shot_ids = {
        clip.source.shot_id
        for track in spec.tracks
        for clip in track.clips
        if isinstance(clip.source, GeneratedSource)
    }
    if shot_ids:
        owned_shots = set(
            (
                await session.scalars(
                    select(Shot.id)
                    .join(Storyboard, Storyboard.id == Shot.storyboard_id)
                    .where(
                        Storyboard.project_id == project_id,
                        Shot.id.in_(shot_ids),
                    )
                )
            ).all()
        )
        missing = shot_ids - owned_shots
        if missing:
            raise AppError(
                status_code=422,
                code="TIMELINE_SHOT_NOT_FOUND",
                message="The timeline references a shot outside this project.",
            )

    asset_ids = {
        clip.source.asset_id
        for track in spec.tracks
        for clip in track.clips
        if isinstance(clip.source, AssetSource)
    }
    if asset_ids:
        owned_assets = set(
            (
                await session.scalars(
                    select(Asset.id).where(
                        Asset.project_id == project_id,
                        Asset.id.in_(asset_ids),
                        Asset.deleted_at.is_(None),
                    )
                )
            ).all()
        )
        missing = asset_ids - owned_assets
        if missing:
            raise AppError(
                status_code=422,
                code="TIMELINE_ASSET_NOT_FOUND",
                message="The timeline references an asset outside this project.",
            )


@router.get("/timeline", response_model=TimelineRead)
async def get_timeline(
    project_id: UUID,
    user: Annotated[User, Depends(get_current_user)],
    session: Annotated[AsyncSession, Depends(get_session)],
) -> TimelineRead:
    await owned_project_or_404(session, project_id, user.id, required_permission="view")
    timeline = await session.scalar(
        select(ProjectTimeline).where(ProjectTimeline.project_id == project_id)
    )
    if timeline is not None:
        return _timeline_read(timeline)

    storyboard = await load_storyboard(session, project_id)
    shots = storyboard.shots if storyboard is not None else []
    spec = legacy_timeline_from_shots(
        {"id": shot.id, "duration_seconds": shot.duration_seconds}
        for shot in shots
    )
    timeline = ProjectTimeline(
        project_id=project_id,
        spec=spec.model_dump(mode="json"),
        checksum=spec.checksum(),
    )
    session.add(timeline)
    await session.commit()
    await session.refresh(timeline)
    return _timeline_read(timeline)


@router.put("/timeline", response_model=TimelineRead)
async def put_timeline(
    project_id: UUID,
    payload: TimelineUpdate,
    user: Annotated[User, Depends(get_current_user)],
    session: Annotated[AsyncSession, Depends(get_session)],
) -> TimelineRead:
    await owned_project_or_404(session, project_id, user.id, required_permission="edit")
    await _validate_sources(session, project_id=project_id, spec=payload.spec)

    timeline = await session.scalar(
        select(ProjectTimeline).where(ProjectTimeline.project_id == project_id)
    )
    if timeline is None:
        timeline = ProjectTimeline(project_id=project_id)
        session.add(timeline)
        await session.flush()
    elif payload.expected_version is not None and timeline.version != payload.expected_version:
        raise AppError(
            status_code=409,
            code="TIMELINE_VERSION_CONFLICT",
            message="The timeline was modified by another request.",
        )

    timeline.spec = payload.spec.model_dump(mode="json")
    timeline.checksum = payload.spec.checksum()
    await session.commit()
    await session.refresh(timeline)
    return _timeline_read(timeline)


def _comment_read(comment: TimelineComment) -> TimelineCommentRead:
    return TimelineCommentRead(
        id=comment.id,
        project_id=comment.project_id,
        author_id=comment.author_id,
        clip_id=comment.clip_id,
        body=comment.body,
        resolved=comment.resolved,
        created_at=comment.created_at,
    )


@router.get("/timeline/comments", response_model=list[TimelineCommentRead])
async def list_timeline_comments(
    project_id: UUID,
    user: Annotated[User, Depends(get_current_user)],
    session: Annotated[AsyncSession, Depends(get_session)],
) -> list[TimelineCommentRead]:
    await owned_project_or_404(session, project_id, user.id, required_permission="view")
    comments = (
        await session.scalars(
            select(TimelineComment)
            .where(TimelineComment.project_id == project_id)
            .order_by(TimelineComment.created_at.asc())
        )
    ).all()
    return [_comment_read(comment) for comment in comments]


@router.post(
    "/timeline/comments",
    response_model=TimelineCommentRead,
    status_code=201,
)
async def create_timeline_comment(
    project_id: UUID,
    payload: TimelineCommentCreate,
    user: Annotated[User, Depends(get_current_user)],
    session: Annotated[AsyncSession, Depends(get_session)],
) -> TimelineCommentRead:
    await owned_project_or_404(session, project_id, user.id, required_permission="edit")
    timeline = await session.scalar(
        select(ProjectTimeline).where(ProjectTimeline.project_id == project_id)
    )
    if payload.clip_id is not None:
        if timeline is None:
            raise AppError(
                status_code=404,
                code="TIMELINE_NOT_FOUND",
                message="The project timeline was not found.",
            )
        spec = TimelineSpec.model_validate(timeline.spec)
        if not any(clip.id == payload.clip_id for track in spec.tracks for clip in track.clips):
            raise AppError(
                status_code=404,
                code="TIMELINE_CLIP_NOT_FOUND",
                message="The timeline clip was not found.",
            )
    comment = TimelineComment(
        project_id=project_id,
        author_id=user.id,
        clip_id=payload.clip_id,
        body=payload.body,
    )
    session.add(comment)
    await session.commit()
    await session.refresh(comment)
    return _comment_read(comment)


@router.patch(
    "/timeline/comments/{comment_id}",
    response_model=TimelineCommentRead,
)
async def update_timeline_comment(
    project_id: UUID,
    comment_id: UUID,
    payload: TimelineCommentUpdate,
    user: Annotated[User, Depends(get_current_user)],
    session: Annotated[AsyncSession, Depends(get_session)],
) -> TimelineCommentRead:
    await owned_project_or_404(session, project_id, user.id, required_permission="edit")
    comment = await session.scalar(
        select(TimelineComment).where(
            TimelineComment.id == comment_id,
            TimelineComment.project_id == project_id,
        )
    )
    if comment is None:
        raise AppError(
            status_code=404,
            code="TIMELINE_COMMENT_NOT_FOUND",
            message="The timeline comment was not found.",
        )
    for field, value in payload.model_dump(exclude_unset=True).items():
        setattr(comment, field, value)
    await session.commit()
    await session.refresh(comment)
    return _comment_read(comment)


@router.get("/timeline/manifest", response_model=TimelineManifest)
async def get_timeline_manifest(
    project_id: UUID,
    user: Annotated[User, Depends(get_current_user)],
    session: Annotated[AsyncSession, Depends(get_session)],
) -> TimelineManifest:
    await owned_project_or_404(session, project_id, user.id, required_permission="view")
    timeline = await session.scalar(
        select(ProjectTimeline).where(ProjectTimeline.project_id == project_id)
    )
    if timeline is None:
        raise AppError(
            status_code=404,
            code="TIMELINE_NOT_FOUND",
            message="The project timeline was not found.",
        )
    manifest = await compile_timeline_manifest(
        session,
        project_id=project_id,
        timeline=timeline,
    )
    await _persist_manifest(session, project_id=project_id, manifest=manifest)
    return manifest


@router.post("/timeline/review", response_model=TimelineReview)
async def review_timeline(
    project_id: UUID,
    user: Annotated[User, Depends(get_current_user)],
    session: Annotated[AsyncSession, Depends(get_session)],
    settings: Annotated[Settings, Depends(get_settings)],
) -> TimelineReview:
    await owned_project_or_404(session, project_id, user.id, required_permission="view")
    timeline = await session.scalar(
        select(ProjectTimeline).where(ProjectTimeline.project_id == project_id)
    )
    if timeline is None:
        raise AppError(
            status_code=404,
            code="TIMELINE_NOT_FOUND",
            message="The project timeline was not found.",
        )
    asset = await _latest_timeline_asset(session, project_id)
    if asset is None:
        raise AppError(
            status_code=404,
            code="TIMELINE_RENDER_NOT_FOUND",
            message="Render the timeline before reviewing it.",
        )
    spec = TimelineSpec.model_validate(timeline.spec)
    expected_duration = max(
        (clip.start + clip.duration for track in spec.tracks for clip in track.clips),
        default=0,
    )
    expected_audio = any(
        track.type == "audio" and bool(track.clips) for track in spec.tracks
    )
    path = await asset_file(asset, settings)
    return await review_timeline_asset(
        path,
        settings=settings,
        expected_duration=expected_duration,
        expected_width=spec.canvas.width,
        expected_height=spec.canvas.height,
        expected_audio=expected_audio,
    )


async def _latest_timeline_asset(session: AsyncSession, project_id: UUID) -> Asset | None:
    return await session.scalar(
        select(Asset)
        .where(
            Asset.project_id == project_id,
            Asset.kind == "export",
            Asset.deleted_at.is_(None),
            Asset.filename.like("%-timeline-%"),
            ~Asset.filename.like("%-preview.mp4"),
        )
        .order_by(Asset.created_at.desc())
    )


async def _persist_manifest(
    session: AsyncSession,
    *,
    project_id: UUID,
    manifest: TimelineManifest,
) -> None:
    existing = await session.scalar(
        select(TimelineManifestRecord).where(
            TimelineManifestRecord.project_id == project_id,
            TimelineManifestRecord.timeline_checksum == manifest.timeline_checksum,
        )
    )
    if existing is None:
        session.add(
            TimelineManifestRecord(
                project_id=project_id,
                timeline_checksum=manifest.timeline_checksum,
                manifest=manifest.model_dump(mode="json"),
            )
        )
        await session.commit()


@router.get("/timeline/manifest/diff")
async def get_timeline_manifest_diff(
    project_id: UUID,
    user: Annotated[User, Depends(get_current_user)],
    session: Annotated[AsyncSession, Depends(get_session)],
) -> dict[str, object]:
    await owned_project_or_404(session, project_id, user.id, required_permission="view")
    timeline = await session.scalar(
        select(ProjectTimeline).where(ProjectTimeline.project_id == project_id)
    )
    if timeline is None:
        raise AppError(
            status_code=404,
            code="TIMELINE_NOT_FOUND",
            message="The project timeline was not found.",
        )
    current = await compile_timeline_manifest(
        session,
        project_id=project_id,
        timeline=timeline,
    )
    await _persist_manifest(session, project_id=project_id, manifest=current)
    records = (
        await session.scalars(
            select(TimelineManifestRecord)
            .where(TimelineManifestRecord.project_id == project_id)
            .order_by(TimelineManifestRecord.created_at.desc())
            .limit(2)
        )
    ).all()
    if len(records) < 2:
        raise AppError(
            status_code=409,
            code="TIMELINE_MANIFEST_HISTORY_MISSING",
            message="At least two timeline manifests are needed for a diff.",
        )
    after = TimelineManifest.model_validate(records[0].manifest)
    before = TimelineManifest.model_validate(records[1].manifest)
    return manifest_diff(before, after)


@router.post(
    "/timeline/clips/{clip_id}/regenerate",
    response_model=TimelineRenderRead,
    status_code=201,
)
async def regenerate_timeline_clip(
    project_id: UUID,
    clip_id: str,
    user: Annotated[User, Depends(get_current_user)],
    session: Annotated[AsyncSession, Depends(get_session)],
    settings: Annotated[Settings, Depends(get_settings)],
) -> TimelineRenderRead:
    project = await owned_project_or_404(
        session, project_id, user.id, required_permission="edit"
    )
    timeline = await session.scalar(
        select(ProjectTimeline).where(ProjectTimeline.project_id == project_id)
    )
    if timeline is None:
        raise AppError(
            status_code=404,
            code="TIMELINE_NOT_FOUND",
            message="The project timeline was not found.",
        )
    spec = TimelineSpec.model_validate(timeline.spec)
    if not any(clip.id == clip_id for track in spec.tracks for clip in track.clips):
        raise AppError(
            status_code=404,
            code="TIMELINE_CLIP_NOT_FOUND",
            message="The timeline clip was not found.",
        )
    manifest = await compile_timeline_manifest(
        session,
        project_id=project_id,
        timeline=timeline,
    )
    node = next((item for item in manifest.nodes if item.clip_id == clip_id), None)
    if node is not None:
        cache_dir = Path(settings.media_dir).expanduser().resolve() / "timeline-cache"  # noqa: ASYNC240
        (cache_dir / f"{node.cache_key}.mp4").unlink(missing_ok=True)
    return await render_project_timeline(
        session,
        project=project,
        timeline=timeline,
        settings=settings,
        requested_by=user.id,
        force=True,
    )


@router.post("/timeline/preview", response_model=TimelineRenderRead, status_code=201)
async def preview_timeline(
    project_id: UUID,
    user: Annotated[User, Depends(get_current_user)],
    session: Annotated[AsyncSession, Depends(get_session)],
    settings: Annotated[Settings, Depends(get_settings)],
) -> TimelineRenderRead:
    project = await owned_project_or_404(
        session, project_id, user.id, required_permission="view"
    )
    source = await _latest_timeline_asset(session, project_id)
    if source is None:
        raise AppError(
            status_code=404,
            code="TIMELINE_RENDER_NOT_FOUND",
            message="Render the timeline before creating a preview.",
        )
    return await create_timeline_preview(
        session,
        project=project,
        source=source,
        settings=settings,
        requested_by=user.id,
    )


def _review_state_read(state: TimelineReviewState | None) -> TimelineReviewStateRead:
    if state is None:
        return TimelineReviewStateRead(
            status="draft",
            note="",
            reviewer_id=None,
            checksum="",
            updated_at=utcnow(),
        )
    return TimelineReviewStateRead(
        status=state.status,
        note=state.note,
        reviewer_id=state.reviewer_id,
        checksum=state.checksum,
        updated_at=state.updated_at,
    )


@router.get("/timeline/review-state", response_model=TimelineReviewStateRead)
async def get_timeline_review_state(
    project_id: UUID,
    user: Annotated[User, Depends(get_current_user)],
    session: Annotated[AsyncSession, Depends(get_session)],
) -> TimelineReviewStateRead:
    await owned_project_or_404(session, project_id, user.id, required_permission="view")
    state = await session.scalar(
        select(TimelineReviewState).where(TimelineReviewState.project_id == project_id)
    )
    return _review_state_read(state)


@router.put("/timeline/review-state", response_model=TimelineReviewStateRead)
async def put_timeline_review_state(
    project_id: UUID,
    payload: TimelineReviewStateUpdate,
    user: Annotated[User, Depends(get_current_user)],
    session: Annotated[AsyncSession, Depends(get_session)],
) -> TimelineReviewStateRead:
    await owned_project_or_404(session, project_id, user.id, required_permission="edit")
    timeline = await session.scalar(
        select(ProjectTimeline).where(ProjectTimeline.project_id == project_id)
    )
    if timeline is None:
        raise AppError(
            status_code=404,
            code="TIMELINE_NOT_FOUND",
            message="The project timeline was not found.",
        )
    state = await session.scalar(
        select(TimelineReviewState).where(TimelineReviewState.project_id == project_id)
    )
    if state is None:
        state = TimelineReviewState(project_id=project_id)
        session.add(state)
    state.status = payload.status
    state.note = payload.note
    state.reviewer_id = user.id
    state.checksum = timeline.checksum
    await session.commit()
    await session.refresh(state)
    return _review_state_read(state)


async def _timeline_gate(
    session: AsyncSession,
    *,
    project_id: UUID,
    settings: Settings,
) -> tuple[TimelineReviewStateRead, Asset, dict[str, object]]:
    timeline = await session.scalar(
        select(ProjectTimeline).where(ProjectTimeline.project_id == project_id)
    )
    if timeline is None:
        raise AppError(
            status_code=404,
            code="TIMELINE_NOT_FOUND",
            message="The project timeline was not found.",
        )
    asset = await _latest_timeline_asset(session, project_id)
    if asset is None:
        raise AppError(
            status_code=404,
            code="TIMELINE_RENDER_NOT_FOUND",
            message="Render the timeline before checking publication.",
        )
    spec = TimelineSpec.model_validate(timeline.spec)
    expected_duration = max(
        (clip.start + clip.duration for track in spec.tracks for clip in track.clips),
        default=0,
    )
    expected_audio = any(
        track.type == "audio" and bool(track.clips) for track in spec.tracks
    )
    path = await asset_file(asset, settings)
    review = await review_timeline_asset(
        path,
        settings=settings,
        expected_duration=expected_duration,
        expected_width=spec.canvas.width,
        expected_height=spec.canvas.height,
        expected_audio=expected_audio,
    )
    unresolved = (
        await session.scalars(
            select(TimelineComment).where(
                TimelineComment.project_id == project_id,
                TimelineComment.resolved.is_(False),
            )
        )
    ).all()
    state = await session.scalar(
        select(TimelineReviewState).where(TimelineReviewState.project_id == project_id)
    )
    failed = any(check.status == "fail" for check in review.checks)
    ready = not failed and not unresolved
    gate = {
        "ready": ready,
        "approved": state is not None and state.status == "approved",
        "publishable": ready
        and state is not None
        and state.status == "approved"
        and state.checksum == timeline.checksum,
        "unresolved_comments": len(unresolved),
        "checks": [check.model_dump() for check in review.checks],
    }
    return _review_state_read(state), asset, gate


@router.get("/timeline/publish-check")
async def timeline_publish_check(
    project_id: UUID,
    user: Annotated[User, Depends(get_current_user)],
    session: Annotated[AsyncSession, Depends(get_session)],
    settings: Annotated[Settings, Depends(get_settings)],
) -> dict[str, object]:
    await owned_project_or_404(session, project_id, user.id, required_permission="view")
    _state, _asset, gate = await _timeline_gate(
        session, project_id=project_id, settings=settings
    )
    return gate


@router.post("/timeline/publish", response_model=TimelinePublishRead)
async def publish_timeline(
    project_id: UUID,
    payload: TimelinePublishRequest,
    user: Annotated[User, Depends(get_current_user)],
    session: Annotated[AsyncSession, Depends(get_session)],
    settings: Annotated[Settings, Depends(get_settings)],
) -> TimelinePublishRead:
    project = await owned_project_or_404(
        session, project_id, user.id, required_permission="edit"
    )
    if not payload.confirm:
        raise AppError(
            status_code=409,
            code="TIMELINE_PUBLISH_NOT_CONFIRMED",
            message="Publishing requires explicit confirmation.",
        )
    _state, asset, gate = await _timeline_gate(
        session, project_id=project_id, settings=settings
    )
    if not gate["publishable"]:
        raise AppError(
            status_code=409,
            code="TIMELINE_PUBLISH_BLOCKED",
            message="The timeline is not approved or did not pass publication checks.",
        )
    read = asset_read(asset)
    if payload.destination == "youtube":
        video_path = await asset_file(asset, settings)
        url = await publish_to_youtube(
            video_path=video_path,
            title=payload.title or project.title,
            description=payload.description or project.brief,
            privacy=payload.privacy,
        )
        return TimelinePublishRead(
            status="published",
            asset_id=asset.id,
            content_url=read.content_url,
            filename=asset.filename,
            url=url,
        )
    return TimelinePublishRead(
        status="handoff_ready",
        asset_id=asset.id,
        content_url=read.content_url,
        filename=asset.filename,
    )


@router.post("/timeline/preview/share", status_code=201)
async def share_timeline_preview(
    project_id: UUID,
    user: Annotated[User, Depends(get_current_user)],
    session: Annotated[AsyncSession, Depends(get_session)],
    settings: Annotated[Settings, Depends(get_settings)],
) -> dict[str, object]:
    project = await owned_project_or_404(
        session, project_id, user.id, required_permission="view"
    )
    source = await _latest_timeline_asset(session, project_id)
    if source is None:
        raise AppError(
            status_code=404,
            code="TIMELINE_RENDER_NOT_FOUND",
            message="Render the timeline before sharing a preview.",
        )
    preview = await create_timeline_preview(
        session,
        project=project,
        source=source,
        settings=settings,
        requested_by=user.id,
    )
    preview_asset = await session.get(Asset, preview.asset_id)
    if preview_asset is None:
        raise AppError(
            status_code=404,
            code="TIMELINE_PREVIEW_NOT_FOUND",
            message="The timeline preview was not found.",
        )
    share, token = await create_share(
        session,
        asset=preview_asset,
        owner_id=user.id,
        expires_in_hours=24,
    )
    return {
        "share_url": f"/api/v1/shares/{token}/content",
        "asset_id": str(preview_asset.id),
        "expires_at": share.expires_at.isoformat(),
    }


@router.post("/timeline/render", response_model=TimelineRenderRead, status_code=201)
async def render_timeline(
    project_id: UUID,
    user: Annotated[User, Depends(get_current_user)],
    session: Annotated[AsyncSession, Depends(get_session)],
    settings: Annotated[Settings, Depends(get_settings)],
) -> TimelineRenderRead:
    project = await owned_project_or_404(
        session, project_id, user.id, required_permission="edit"
    )
    timeline = await session.scalar(
        select(ProjectTimeline).where(ProjectTimeline.project_id == project_id)
    )
    if timeline is None:
        raise AppError(
            status_code=404,
            code="TIMELINE_NOT_FOUND",
            message="The project timeline was not found.",
        )
    return await render_project_timeline(
        session,
        project=project,
        timeline=timeline,
        settings=settings,
        requested_by=user.id,
    )
