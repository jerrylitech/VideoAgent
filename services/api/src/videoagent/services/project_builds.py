"""Build manifests for a video project.

Phase 2a creates a deterministic manifest only.  Execution and artifact
materialization come next; the manifest is already the review/rollback unit.
"""

from __future__ import annotations

import asyncio
import hashlib
import json
import shutil
import time
from datetime import UTC, datetime
from pathlib import Path
from typing import Any
from urllib.parse import unquote, urlparse
from uuid import UUID

import httpx
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from videoagent.config import Settings
from videoagent.errors import AppError
from videoagent.models import (
    Asset,
    BuildArtifact,
    Project,
    ProjectBuild,
    ResourceSelection,
    Shot,
    ShotProgram,
    utcnow,
)
from videoagent.providers.base import GenerationRequest, VideoProvider
from videoagent.services.credits import refund_credits, reserve_credits
from videoagent.services.media import asset_file
from videoagent.services.model_catalog import resolve_model_id
from videoagent.services.project_events import project_projection
from videoagent.services.provider_capabilities import capabilities_for
from videoagent.services.shot_program import VisualProgram, lower_visual_program
from videoagent.services.storyboards import load_storyboard


def _program_checksum(program: Any) -> str | None:
    if program is None:
        return None
    payload = json.dumps(program, sort_keys=True, separators=(",", ":"))
    return hashlib.sha256(payload.encode("utf-8")).hexdigest()


def _cache_key(
    shot: Any,
    program_checksum: str | None = None,
    control_video_checksum: str | None = None,
) -> str:
    payload = {
        "shot_id": str(shot.id),
        "index": shot.index,
        "prompt_en": shot.prompt_en,
        "prompt_zh": shot.prompt_zh,
        "duration_seconds": shot.duration_seconds,
        "aspect_ratio": shot.aspect_ratio,
        "generation_mode": shot.generation_mode,
        "visual_program": program_checksum,
        "control_video": control_video_checksum,
    }
    canonical = json.dumps(payload, sort_keys=True, separators=(",", ":"))
    return hashlib.sha256(canonical.encode()).hexdigest()


async def project_manifest(session: AsyncSession, project_id: UUID) -> dict[str, Any]:
    project = await session.get(Project, project_id)
    if project is None:
        raise AppError(
            status_code=404,
            code="PROJECT_NOT_FOUND",
            message="The project was not found.",
        )
    storyboard = await load_storyboard(session, project_id)
    _, project_seq = await project_projection(session, project_id)
    version = storyboard.version if storyboard is not None else 0
    shots = []
    programs: dict[UUID, dict[str, object]] = {}
    if storyboard is not None:
        records = (
            await session.scalars(
                select(ShotProgram).where(
                    ShotProgram.shot_id.in_([shot.id for shot in storyboard.shots])
                )
            )
        ).all()
        programs = {record.shot_id: record.program for record in records}
    previews = {}
    if storyboard is not None:
        preview_assets = (
            await session.scalars(
                select(Asset)
                .where(
                    Asset.project_id == project_id,
                    Asset.shot_id.in_([shot.id for shot in storyboard.shots]),
                    Asset.kind == "export",
                    Asset.deleted_at.is_(None),
                    Asset.filename.like("%-control-preview.mp4"),
                )
                .order_by(Asset.created_at.desc())
            )
        ).all()
        for preview in preview_assets:
            if preview.shot_id is not None and preview.shot_id not in previews:
                previews[preview.shot_id] = preview
    if storyboard is not None:
        for shot in sorted(storyboard.shots, key=lambda item: item.index):
            program_checksum = _program_checksum(programs.get(shot.id))
            control_video = previews.get(shot.id)
            control_video_checksum = control_video.checksum if control_video else None
            shots.append(
                {
                    "shot_id": str(shot.id),
                    "index": shot.index,
                    "revision": shot.revision,
                    "cache_key": _cache_key(
                        shot,
                        program_checksum,
                        control_video_checksum,
                    ),
                    "duration_seconds": shot.duration_seconds,
                    "aspect_ratio": shot.aspect_ratio,
                    "generation_mode": shot.generation_mode,
                    "visual_program": program_checksum,
                    "control_video": control_video_checksum,
                }
            )
    return {
        "project_id": str(project.id),
        "project_seq": project_seq,
        "storyboard_version": version,
        "shots": shots,
        "created_at": datetime.now(UTC).isoformat(),
    }


async def create_manifest_build(
    session: AsyncSession,
    *,
    project_id: UUID,
) -> ProjectBuild:
    manifest = await project_manifest(session, project_id)
    build = ProjectBuild(
        project_id=project_id,
        project_seq=int(manifest["project_seq"]),
        storyboard_version=int(manifest["storyboard_version"]),
        status="planned",
        manifest=manifest,
    )
    session.add(build)
    await session.flush()
    await session.commit()
    await session.refresh(build)
    return build


async def _copy_result(
    *,
    result_url: str,
    target: Path,
    settings: Settings,
) -> None:
    target.parent.mkdir(parents=True, exist_ok=True)
    if result_url.startswith("mock://"):
        source = (
            Path(__file__).resolve().parents[5]  # noqa: ASYNC240
            / "apps"
            / "web"
            / "public"
            / "media"
            / "vlog-hero.mp4"
        )
        await asyncio.to_thread(shutil.copyfile, source, target)
        return
    if result_url.startswith("file://"):
        source = Path(unquote(result_url[7:])).expanduser()  # noqa: ASYNC240
        if not source.is_file():
            raise RuntimeError("Provider result file is missing.")
        await asyncio.to_thread(shutil.copyfile, source, target)
        return
    parsed = urlparse(result_url)
    if parsed.scheme not in {"http", "https"}:
        raise RuntimeError("Provider returned an unsupported result URL.")
    async with (
        httpx.AsyncClient(follow_redirects=True, timeout=120) as client,
        client.stream("GET", result_url) as response,
    ):
        response.raise_for_status()
        size = 0
        with target.open("wb") as file:
            async for chunk in response.aiter_bytes():
                size += len(chunk)
                if size > settings.max_upload_bytes:
                    raise RuntimeError("Provider result is too large.")
                file.write(chunk)


async def _cached_artifact(
    session: AsyncSession,
    *,
    project_id: UUID,
    cache_key: str,
    media_dir: Path,
) -> BuildArtifact | None:
    artifact = await session.scalar(
        select(BuildArtifact)
        .join(ProjectBuild, ProjectBuild.id == BuildArtifact.build_id)
        .where(
            ProjectBuild.project_id == project_id,
            ProjectBuild.status == "succeeded",
            BuildArtifact.cache_key == cache_key,
        )
        .order_by(BuildArtifact.created_at.desc())
        .limit(1)
    )
    if artifact is None:
        return None
    if not (media_dir / artifact.storage_key).is_file():
        return None
    return artifact


EXECUTOR_VERSION = "3"


def _provider_model(provider: VideoProvider, settings: Settings) -> str:
    name = provider.name
    if name == "wanx":
        return settings.wanx_model
    if name == "pippit":
        return settings.pippit_video_model or "Seedance_2.5"
    if name == "comfyui":
        return settings.comfyui_model
    return "default"


def _project_model(
    project: Project | None,
    *,
    provider: VideoProvider,
    settings: Settings,
) -> tuple[str, str]:
    if project is not None:
        import re

        match = re.search(
            r"(?:^|·\s*)(Kling|Pippit|Wanx|ComfyUI|Comfyui)/([^·\n]+)",
            project.brief,
        )
        if match is not None and match.group(1).lower() == provider.name:
            return resolve_model_id(provider.name, match.group(2).strip()), "project"
    return _provider_model(provider, settings), "server-default"


async def _shot_references(
    session: AsyncSession,
    *,
    shot_id: UUID,
) -> list[Asset]:
    selection_ids = await session.scalars(
        select(ResourceSelection.asset_id).where(
            ResourceSelection.resource_type == "shot",
            ResourceSelection.resource_id == shot_id,
        )
    )
    ids = list(selection_ids)
    if not ids:
        return []
    assets = await session.scalars(
        select(Asset).where(Asset.id.in_(ids), Asset.deleted_at.is_(None))
    )
    return list(assets)


def _reference_percentage(prompt: str) -> int:
    lower = prompt.lower()
    if any(word in lower for word in ("close-up", "closeup", "macro", "portrait", "face")):
        return 50
    if any(word in lower for word in ("medium", "waist", "upper body", "three-quarter", "bust")):
        return 75
    if any(
        word in lower
        for word in (
            "wide",
            "full body",
            "full-body",
            "walking",
            "standing",
            "alley",
            "rooftop",
            "crosswalk",
            "tracking",
        )
    ):
        return 100
    return 50


async def _auto_character_reference(
    session: AsyncSession,
    *,
    project_id: UUID,
    prompt: str,
) -> Asset | None:
    storyboard = await load_storyboard(session, project_id)
    if storyboard is None:
        return None
    prompt_lower = prompt.lower()
    character = next(
        (
            item
            for item in storyboard.characters
            if item.name.lower() in prompt_lower
            or item.name.split()[0].lower() in prompt_lower
        ),
        None,
    )
    if character is None:
        return None
    assets = list(
        await session.scalars(
            select(Asset).where(
                Asset.project_id == project_id,
                Asset.deleted_at.is_(None),
                Asset.filename.like(f"character-{character.id}-%"),
                Asset.content_type.like("image/%"),
            )
        )
    )
    if not assets:
        raise AppError(
            status_code=422,
            code="CHARACTER_REFERENCE_REQUIRED",
            message=f"No reference image is available for {character.name}.",
        )
    target = _reference_percentage(prompt)

    def percentage(asset: Asset) -> int:
        import re

        match = re.search(r"-(\d{2,3})(?:%|\.)", asset.filename)
        return int(match.group(1)) if match else 75

    return min(assets, key=lambda asset: abs(percentage(asset) - target))


def _execution_cache_key(
    *,
    content_key: str,
    provider: VideoProvider,
    model: str,
    references: list[Asset],
) -> str:
    dependencies = {
        "content": content_key,
        "provider": provider.name,
        "model": model,
        "references": sorted(asset.checksum for asset in references),
        "executor": EXECUTOR_VERSION,
    }
    canonical = json.dumps(dependencies, sort_keys=True, separators=(",", ":"))
    return hashlib.sha256(canonical.encode()).hexdigest()


async def execute_provider_build(
    session: AsyncSession,
    *,
    build: ProjectBuild,
    provider: VideoProvider,
    settings: Settings,
    user_id: UUID,
    regenerate_shot_ids: set[UUID] | None = None,
    resolved_model: str | None = None,
) -> ProjectBuild:
    """Execute every manifest shot through the configured video provider."""
    if build.status not in {"planned", "failed", "queued"}:
        raise AppError(
            status_code=409,
            code="BUILD_NOT_EXECUTABLE",
            message="Only planned or failed builds can be executed.",
        )
    shots = build.manifest.get("shots", [])
    if not isinstance(shots, list):
        shots = []
    raw_artifacts = build.manifest.get("artifacts", [])
    artifacts: list[dict[str, object]] = (
        [item for item in raw_artifacts if isinstance(item, dict)]
        if isinstance(raw_artifacts, list)
        else []
    )
    media_dir = Path(settings.media_dir).expanduser().resolve()  # noqa: ASYNC240
    media_dir.mkdir(parents=True, exist_ok=True)
    project = await session.get(Project, build.project_id)
    if resolved_model:
        model_key, model_source = resolved_model, "project"
    else:
        model_key, model_source = _project_model(
            project,
            provider=provider,
            settings=settings,
        )

    for item in shots:
        if not isinstance(item, dict) or not item.get("shot_id"):
            continue
        shot = await session.get(Shot, UUID(str(item["shot_id"])))
        if shot is None:
            build.status = "failed"
            build.manifest = {**build.manifest, "error": "A manifest shot no longer exists."}
            build.updated_at = utcnow()
            await session.commit()
            return build
        references = await _shot_references(session, shot_id=shot.id)
        auto_reference = await _auto_character_reference(
            session,
            project_id=build.project_id,
            prompt=f"{shot.description} {shot.prompt_en}",
        )
        if auto_reference is not None and all(item.id != auto_reference.id for item in references):
            references.append(auto_reference)
        reference_paths = [str(await asset_file(asset, settings)) for asset in references]
        reference_images = [
            path
            for asset, path in zip(references, reference_paths, strict=False)
            if asset.content_type.startswith("image/")
        ]
        reference_videos = [
            path
            for asset, path in zip(references, reference_paths, strict=False)
            if asset.content_type.startswith("video/")
        ]
        reference_audio = [
            path
            for asset, path in zip(references, reference_paths, strict=False)
            if asset.content_type.startswith("audio/")
        ]
        content_key = str(item.get("cache_key") or "")
        cache_key = (
            _execution_cache_key(
                content_key=content_key,
                provider=provider,
                model=model_key,
                references=references,
            )
            if content_key
            else ""
        )
        force_regenerate = bool(regenerate_shot_ids and shot.id in regenerate_shot_ids)
        cached = (
            await _cached_artifact(
                session,
                project_id=build.project_id,
                cache_key=cache_key,
                media_dir=media_dir,
            )
            if cache_key and not force_regenerate
            else None
        )
        if cached is not None:
            target = media_dir / f"builds/{build.id}/{shot.id}.mp4"
            target.parent.mkdir(parents=True, exist_ok=True)
            await asyncio.to_thread(
                shutil.copyfile,
                media_dir / cached.storage_key,
                target,
            )
            artifact = BuildArtifact(
                build_id=build.id,
                kind=cached.kind,
                storage_key=f"builds/{build.id}/{shot.id}.mp4",
                checksum=cached.checksum,
                byte_size=cached.byte_size,
                cache_key=cache_key,
                provider=cached.provider,
                model=cached.model,
                details={"shot_id": str(shot.id), "cache_hit": True},
            )
            session.add(artifact)
            await session.flush()
            artifacts.append(
                {
                    "shot_id": str(shot.id),
                    "artifact_id": str(artifact.id),
                    "storage_key": artifact.storage_key,
                    "checksum": artifact.checksum,
                    "cache_hit": True,
                    "reference_checksums": sorted(asset.checksum for asset in references),
                }
            )
            shot.status = "completed"
            continue
        program_record = await session.scalar(
            select(ShotProgram).where(ShotProgram.shot_id == shot.id)
        )
        prompt = shot.prompt_en
        if program_record is not None:
            prompt = lower_visual_program(
                VisualProgram.model_validate(program_record.program),
                shot.prompt_en,
            )
        control_video_path = None
        if program_record is not None and capabilities_for(provider.name).supports_control_video:
            control_video = await session.scalar(
                select(Asset)
                .where(
                    Asset.project_id == build.project_id,
                    Asset.shot_id == shot.id,
                    Asset.kind == "export",
                    Asset.deleted_at.is_(None),
                    Asset.filename.like("%-control-preview.mp4"),
                )
                .order_by(Asset.created_at.desc())
            )
            if control_video is not None:
                control_video_path = str(await asset_file(control_video, settings))
        request = GenerationRequest(
            shot_id=shot.id,
            prompt=prompt,
            duration_seconds=shot.duration_seconds,
            aspect_ratio=shot.aspect_ratio,
            generation_mode=shot.generation_mode,
            model=model_key,
            reference_image_path=reference_images[0] if reference_images else None,
            reference_image_paths=reference_images,
            reference_video_paths=reference_videos,
            reference_audio_paths=reference_audio,
            control_video_path=control_video_path,
        )
        estimate = await provider.estimate(request)
        reference_id = f"build:{build.id}:{shot.id}"
        await reserve_credits(
            session,
            user_id=user_id,
            amount=estimate.credits,
            reference_id=reference_id,
            settings=settings,
        )
        try:
            provider_job = await provider.submit(request)
            deadline = time.monotonic() + settings.video_build_timeout_seconds
            while provider_job.status not in {"succeeded", "failed", "cancelled"}:
                if time.monotonic() >= deadline:
                    raise RuntimeError("Provider build timed out.")
                await asyncio.sleep(settings.video_build_poll_seconds)
                provider_job = await provider.status(provider_job.task_id)
            if provider_job.status != "succeeded" or not provider_job.result_url:
                raise RuntimeError(
                    f"Provider finished with status {provider_job.status} and no result."
                )
            target = media_dir / f"builds/{build.id}/{shot.id}.mp4"
            await _copy_result(
                result_url=provider_job.result_url,
                target=target,
                settings=settings,
            )
            content = await asyncio.to_thread(target.read_bytes)
            artifact = BuildArtifact(
                build_id=build.id,
                kind="video",
                storage_key=f"builds/{build.id}/{shot.id}.mp4",
                checksum=hashlib.sha256(content).hexdigest(),
                byte_size=len(content),
                cache_key=cache_key or None,
                provider=provider_job.provider,
                model=model_key,
                details={
                    "shot_id": str(shot.id),
                    "provider": provider_job.provider,
                    "provider_task_id": provider_job.task_id,
                    "cache_hit": False,
                    "content_cache_key": content_key,
                    "model_source": model_source,
                    "reference_checksums": sorted(asset.checksum for asset in references),
                },
            )
            session.add(artifact)
            await session.flush()
            artifacts.append(
                {
                    "shot_id": str(shot.id),
                    "artifact_id": str(artifact.id),
                    "storage_key": artifact.storage_key,
                    "checksum": artifact.checksum,
                    "cache_hit": False,
                    "reference_checksums": sorted(asset.checksum for asset in references),
                }
            )
            shot.status = "completed"
        except Exception as exc:
            await refund_credits(
                session,
                user_id=user_id,
                reference_id=reference_id,
                settings=settings,
            )
            build.status = "failed"
            build.manifest = {
                **build.manifest,
                "artifacts": artifacts,
                "error": str(exc)[:500],
            }
            build.updated_at = utcnow()
            await session.commit()
            return build

    build.manifest = {**build.manifest, "artifacts": artifacts}
    build.status = "succeeded"
    build.updated_at = utcnow()
    await session.commit()
    await session.refresh(build)
    return build


async def build_diff(
    session: AsyncSession,
    *,
    project_id: UUID,
    base_build_id: UUID,
    target_build_id: UUID,
) -> dict[str, object]:
    base = await get_project_build(session, project_id=project_id, build_id=base_build_id)
    target = await get_project_build(session, project_id=project_id, build_id=target_build_id)

    def shots(build: ProjectBuild) -> dict[str, dict[str, object]]:
        raw = build.manifest.get("shots", [])
        items = raw if isinstance(raw, list) else []
        return {
            str(item.get("shot_id")): item
            for item in items
            if isinstance(item, dict) and item.get("shot_id")
        }

    before, after = shots(base), shots(target)
    added: list[dict[str, object]] = []
    removed: list[dict[str, object]] = []
    changed: list[dict[str, object]] = []
    unchanged: list[dict[str, object]] = []
    for shot_id in sorted(set(before) | set(after)):
        old = before.get(shot_id)
        new = after.get(shot_id)
        if old is None:
            added.append(
                {
                    "shot_id": shot_id,
                    "after_cache_key": new.get("cache_key") if new else None,
                    "status": "added",
                }
            )
        elif new is None:
            removed.append(
                {
                    "shot_id": shot_id,
                    "before_cache_key": old.get("cache_key"),
                    "status": "removed",
                }
            )
        elif old.get("cache_key") != new.get("cache_key"):
            changed.append(
                {
                    "shot_id": shot_id,
                    "before_cache_key": old.get("cache_key"),
                    "after_cache_key": new.get("cache_key"),
                    "status": "changed",
                }
            )
        else:
            unchanged.append(
                {
                    "shot_id": shot_id,
                    "before_cache_key": old.get("cache_key"),
                    "after_cache_key": new.get("cache_key"),
                    "status": "unchanged",
                }
            )
    raw_artifacts = target.manifest.get("artifacts", [])
    artifacts = raw_artifacts if isinstance(raw_artifacts, list) else []
    cache_hits = sum(1 for item in artifacts if isinstance(item, dict) and item.get("cache_hit"))
    provider_calls = sum(
        1 for item in artifacts if isinstance(item, dict) and item.get("cache_hit") is False
    )
    return {
        "base_build_id": str(base.id),
        "target_build_id": str(target.id),
        "added": added,
        "removed": removed,
        "changed": changed,
        "unchanged": unchanged,
        "cache_hits": cache_hits,
        "provider_calls": provider_calls,
    }


async def list_project_builds(
    session: AsyncSession,
    *,
    project_id: UUID,
    limit: int = 50,
) -> list[ProjectBuild]:
    result = await session.scalars(
        select(ProjectBuild)
        .where(ProjectBuild.project_id == project_id)
        .order_by(ProjectBuild.created_at.desc())
        .limit(min(max(limit, 1), 100))
    )
    return list(result)


async def get_project_build(
    session: AsyncSession,
    *,
    project_id: UUID,
    build_id: UUID,
) -> ProjectBuild:
    build = await session.scalar(
        select(ProjectBuild).where(
            ProjectBuild.id == build_id,
            ProjectBuild.project_id == project_id,
        )
    )
    if build is None:
        raise AppError(
            status_code=404,
            code="BUILD_NOT_FOUND",
            message="The build was not found.",
        )
    return build
