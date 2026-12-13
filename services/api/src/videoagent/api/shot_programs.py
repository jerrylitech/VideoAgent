"""Shot IR / Visual Program API."""

from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from videoagent.api.dependencies import get_current_user, get_session, get_settings
from videoagent.config import Settings
from videoagent.errors import AppError
from videoagent.models import Shot, ShotProgram, User
from videoagent.schemas import TimelineRenderRead
from videoagent.services.provider_capabilities import capabilities_for
from videoagent.services.shot_control_preview import create_control_preview
from videoagent.services.shot_program import (
    VisualProgram,
    control_video_policy,
    lower_visual_program,
)
from videoagent.services.storyboards import load_storyboard, owned_project_or_404

router = APIRouter(
    prefix="/projects/{project_id}/storyboard/shots/{shot_id}/program",
    tags=["shot-programs"],
)


async def _shot_or_404(
    session: AsyncSession, project_id: UUID, shot_id: UUID
) -> Shot:
    storyboard = await load_storyboard(session, project_id)
    shot = (
        next((item for item in storyboard.shots if item.id == shot_id), None)
        if storyboard is not None
        else None
    )
    if shot is None:
        raise AppError(
            status_code=404,
            code="SHOT_NOT_FOUND",
            message="The shot was not found.",
        )
    return shot


@router.get("")
async def get_shot_program(
    project_id: UUID,
    shot_id: UUID,
    user: Annotated[User, Depends(get_current_user)],
    session: Annotated[AsyncSession, Depends(get_session)],
) -> dict[str, object]:
    await owned_project_or_404(session, project_id, user.id, required_permission="view")
    await _shot_or_404(session, project_id, shot_id)
    record = await session.scalar(
        select(ShotProgram).where(ShotProgram.shot_id == shot_id)
    )
    if record is None:
        raise AppError(
            status_code=404,
            code="SHOT_PROGRAM_NOT_FOUND",
            message="The shot does not have a visual program.",
        )
    return {
        "program": record.program,
        "compiler_version": record.compiler_version,
    }


@router.put("")
async def put_shot_program(
    project_id: UUID,
    shot_id: UUID,
    payload: VisualProgram,
    user: Annotated[User, Depends(get_current_user)],
    session: Annotated[AsyncSession, Depends(get_session)],
) -> dict[str, object]:
    await owned_project_or_404(session, project_id, user.id, required_permission="edit")
    shot = await _shot_or_404(session, project_id, shot_id)
    if payload.duration_seconds > shot.duration_seconds:
        raise AppError(
            status_code=422,
            code="SHOT_PROGRAM_DURATION_INVALID",
            message="Visual program duration exceeds the shot duration.",
        )
    record = await session.scalar(
        select(ShotProgram).where(ShotProgram.shot_id == shot_id)
    )
    if record is None:
        record = ShotProgram(shot_id=shot_id)
        session.add(record)
    record.program = payload.model_dump(mode="json")
    await session.commit()
    await session.refresh(record)
    return {
        "program": record.program,
        "compiler_version": record.compiler_version,
    }


@router.post("/control-preview", status_code=201)
async def create_shot_control_preview(
    project_id: UUID,
    shot_id: UUID,
    user: Annotated[User, Depends(get_current_user)],
    session: Annotated[AsyncSession, Depends(get_session)],
    settings: Annotated[Settings, Depends(get_settings)],
 ) -> TimelineRenderRead:
    await owned_project_or_404(session, project_id, user.id, required_permission="view")
    await _shot_or_404(session, project_id, shot_id)
    record = await session.scalar(
        select(ShotProgram).where(ShotProgram.shot_id == shot_id)
    )
    if record is None:
        raise AppError(
            status_code=404,
            code="SHOT_PROGRAM_NOT_FOUND",
            message="The shot does not have a visual program.",
        )
    return await create_control_preview(
        program=VisualProgram.model_validate(record.program),
        session=session,
        project_id=project_id,
        shot_id=shot_id,
        owner_id=user.id,
        settings=settings,
    )


@router.post("/lower")
async def lower_shot_program(
    project_id: UUID,
    shot_id: UUID,
    user: Annotated[User, Depends(get_current_user)],
    session: Annotated[AsyncSession, Depends(get_session)],
    provider: str = "mock",
) -> dict[str, object]:
    await owned_project_or_404(session, project_id, user.id, required_permission="view")
    shot = await _shot_or_404(session, project_id, shot_id)
    record = await session.scalar(
        select(ShotProgram).where(ShotProgram.shot_id == shot_id)
    )
    if record is None:
        raise AppError(
            status_code=404,
            code="SHOT_PROGRAM_NOT_FOUND",
            message="The shot does not have a visual program.",
        )
    program = VisualProgram.model_validate(record.program)
    capabilities = capabilities_for(provider)
    return {
        "prompt": lower_visual_program(program, shot.prompt_en),
        "control_video_policy": control_video_policy(capabilities),
        "supports_control_video": capabilities.supports_control_video,
        "provider": provider,
    }
