"""Minimal 2D control-preview renderer for a VisualProgram."""

from __future__ import annotations

import asyncio
import hashlib
from pathlib import Path
from uuid import UUID, uuid4

from sqlalchemy.ext.asyncio import AsyncSession

from videoagent.config import Settings
from videoagent.errors import AppError
from videoagent.models import Asset
from videoagent.schemas import TimelineRenderRead
from videoagent.services.media import asset_read
from videoagent.services.shot_program import VisualProgram


async def _run(command: list[str]) -> None:
    process = await asyncio.create_subprocess_exec(
        *command,
        stdout=asyncio.subprocess.PIPE,
        stderr=asyncio.subprocess.PIPE,
    )
    _, stderr = await process.communicate()
    if process.returncode != 0:
        raise AppError(
            status_code=422,
            code="CONTROL_PREVIEW_FAILED",
            message=stderr.decode("utf-8", errors="replace")[-1200:],
        )


def _num(params: dict[str, float | str], key: str, default: float) -> float:
    try:
        return float(params.get(key, default))
    except (TypeError, ValueError):
        return default


def _progress(start: float, end: float) -> str:
    duration = max(end - start, 0.001)
    return f"clip((t-{start:.3f})/{duration:.3f},0,1)"


def _preview_filters(program: VisualProgram, width: int, height: int) -> str:
    filters: list[str] = []
    colors = ("0x4cc9f0", "0xf72585", "0x80ed99", "0xffd166", "0xb388ff")
    for index, entity in enumerate(program.entities):
        column = index % 3
        row = index // 3
        base_x = 40 + column * (width - 80) // 3
        base_y = 50 + row * 90
        box_w, box_h = 150, 64
        translate = next(
            (
                action
                for action in program.actions
                if action.target == entity.id and action.kind == "translate"
            ),
            None,
        )
        scale = next(
            (
                action
                for action in program.actions
                if action.target == entity.id and action.kind == "scale"
            ),
            None,
        )
        progress = _progress(translate.start, translate.end) if translate else None
        if translate and progress:
            dx = _num(translate.params, "dx", 0)
            dy = _num(translate.params, "dy", 0)
            x_expr = f"'{base_x}+({dx})*{progress}'"
            y_expr = f"'{base_y}+({dy})*{progress}'"
        else:
            x_expr = str(base_x)
            y_expr = str(base_y)
        if scale:
            factor = _num(scale.params, "factor", 0.25)
            w_expr = f"'{box_w}*(1+({factor})*{_progress(scale.start, scale.end)})'"
            h_expr = f"'{box_h}*(1+({factor})*{_progress(scale.start, scale.end)})'"
        else:
            w_expr = str(box_w)
            h_expr = str(box_h)
        filters.append(
            f"drawbox=x={x_expr}:y={y_expr}:w={w_expr}:h={h_expr}:"
            f"color={colors[index % len(colors)]}@0.85:t=fill"
        )
        filters.append(
            f"drawtext=text='{entity.name.replace(chr(39), chr(92) + chr(39))}':"
            f"x={x_expr}+12:y={y_expr}+22:fontsize=20:fontcolor=white"
        )
    for action in program.actions:
        filters.append(
            f"drawtext=text='{action.target} {action.kind} {action.start:.1f}-{action.end:.1f}s':"
            f"x=36:y=h-54:fontsize=18:fontcolor=0x9fe7ff:"
            f"enable='between(t,{action.start:.3f},{action.end:.3f})'"
        )
    if program.camera.movement != "static":
        filters.append(
            f"drawtext=text='camera {program.camera.movement}':"
            f"x=w-tw-36:y=h-54:fontsize=18:fontcolor=0xffd166"
        )
    filters.append(
        "drawtext=text='CONTROL PREVIEW':x=w-tw-36:y=24:"
        "fontsize=18:fontcolor=0x9fe7ff"
    )
    return ",".join(filters)


async def create_control_preview(
    *,
    program: VisualProgram,
    session: AsyncSession,
    project_id: UUID,
    owner_id: UUID,
    settings: Settings,
) -> TimelineRenderRead:
    width, height, fps = 640, 360, 24
    duration = min(program.duration_seconds, 5.0)
    media_dir = Path(settings.media_dir).expanduser().resolve()  # noqa: ASYNC240
    media_dir.mkdir(parents=True, exist_ok=True)
    storage_key = f"control-preview-{uuid4().hex}.mp4"
    target = media_dir / storage_key
    await _run(
        [
            settings.ffmpeg_command,
            "-y",
            "-f",
            "lavfi",
            "-i",
            f"color=c=0x101418:s={width}x{height}:r={fps}:d={duration:.3f}",
            "-vf",
            _preview_filters(program, width, height),
            "-an",
            "-c:v",
            "libx264",
            "-pix_fmt",
            "yuv420p",
            str(target),
        ]
    )
    content = await asyncio.to_thread(target.read_bytes)
    label = program.entities[0].id if program.entities else "program"
    asset = Asset(
        owner_id=owner_id,
        project_id=project_id,
        kind="export",
        filename=f"shot-{label}-control-preview.mp4",
        content_type="video/mp4",
        storage_key=storage_key,
        byte_size=len(content),
        checksum=hashlib.sha256(content).hexdigest(),
        permission="private",
    )
    session.add(asset)
    await session.commit()
    await session.refresh(asset)
    read = asset_read(asset)
    return TimelineRenderRead(
        asset_id=asset.id,
        content_url=read.content_url,
        filename=asset.filename,
    )
