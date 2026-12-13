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


def _preview_graph(
    program: VisualProgram,
    width: int,
    height: int,
    rotate_inputs: dict[str, int],
) -> list[str]:
    filters: list[str] = ["[0:v]null[base]"]
    current = "base"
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
        rotate = next(
            (
                action
                for action in program.actions
                if action.target == entity.id and action.kind == "rotate"
            ),
            None,
        )
        progress = _progress(translate.start, translate.end) if translate else None
        dx = _num(translate.params, "dx", 0) if translate else 0
        dy = _num(translate.params, "dy", 0) if translate else 0
        center_x = (
            f"{base_x + box_w / 2}+({dx})*{progress}"
            if progress
            else str(base_x + box_w / 2)
        )
        center_y = (
            f"{base_y + box_h / 2}+({dy})*{progress}"
            if progress
            else str(base_y + box_h / 2)
        )
        label = f"entity{index}"
        text = entity.name.replace(chr(39), chr(92) + chr(39))

        if rotate and entity.id in rotate_inputs:
            angle = f"2*PI*{_progress(rotate.start, rotate.end)}"
            input_index = rotate_inputs[entity.id]
            rotate_label = f"rot{index}"
            filters.append(
                f"[{input_index}:v]format=rgba,"
                f"rotate=angle='{angle}':fillcolor=none:ow=rotw(iw):oh=roth(ih),"
                f"setpts=PTS-STARTPTS[{rotate_label}]"
            )
            overlay_label = f"overlay{index}"
            filters.append(
                f"[{current}][{rotate_label}]overlay=x='{center_x}-w/2':"
                f"y='{center_y}-h/2'[{overlay_label}]"
            )
            current = overlay_label
        else:
            if progress:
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
                f"[{current}]drawbox=x={x_expr}:y={y_expr}:w={w_expr}:h={h_expr}:"
                f"color={colors[index % len(colors)]}@0.85:t=fill[{label}]"
            )
            current = label

        label_out = f"label{index}"
        filters.append(
            f"[{current}]drawtext=text='{text}':"
            f"x={base_x + 12}:y={base_y + 22}:fontsize=20:fontcolor=white[{label_out}]"
        )
        current = label_out

    for annotation_index, action in enumerate(program.actions):
        out = f"annotation{annotation_index}"
        action_text = (
            f"{action.target} {action.kind} "
            f"{action.start:.1f}-{action.end:.1f}s"
        )
        filters.append(
            f"[{current}]drawtext=text='{action_text}':"
            f"x=36:y=h-54:fontsize=18:fontcolor=0x9fe7ff:"
            f"enable='between(t,{action.start:.3f},{action.end:.3f})'[{out}]"
        )
        current = out
    if program.camera.movement != "static":
        out = "camera_label"
        filters.append(
            f"[{current}]drawtext=text='camera {program.camera.movement}':"
            f"x=w-tw-36:y=h-54:fontsize=18:fontcolor=0xffd166[{out}]"
        )
        current = out
    filters.append(
        f"[{current}]drawtext=text='CONTROL PREVIEW':x=w-tw-36:y=24:"
        "fontsize=18:fontcolor=0x9fe7ff[vout]"
    )
    return filters


async def create_control_preview(
    *,
    program: VisualProgram,
    session: AsyncSession,
    project_id: UUID,
    shot_id: UUID,
    owner_id: UUID,
    settings: Settings,
) -> TimelineRenderRead:
    width, height, fps = 640, 360, 24
    duration = min(program.duration_seconds, 5.0)
    media_dir = Path(settings.media_dir).expanduser().resolve()  # noqa: ASYNC240
    media_dir.mkdir(parents=True, exist_ok=True)
    storage_key = f"control-preview-{uuid4().hex}.mp4"
    target = media_dir / storage_key
    rotate_entities = [
        entity
        for entity in program.entities
        if any(
            action.target == entity.id and action.kind == "rotate"
            for action in program.actions
        )
    ]
    command = [
        settings.ffmpeg_command,
        "-y",
        "-f",
        "lavfi",
        "-i",
        f"color=c=0x101418:s={width}x{height}:r={fps}:d={duration:.3f}",
    ]
    rotate_inputs: dict[str, int] = {}
    for index, entity in enumerate(rotate_entities, start=1):
        rotate_inputs[entity.id] = index
        command.extend(
            [
                "-f",
                "lavfi",
                "-i",
                f"color=c=0x4cc9f0:s=150x64:r={fps}:d={duration:.3f}",
            ]
        )
    command.extend(
        [
            "-filter_complex",
            ";".join(_preview_graph(program, width, height, rotate_inputs)),
            "-map",
            "[vout]",
            "-an",
            "-c:v",
            "libx264",
            "-pix_fmt",
            "yuv420p",
            str(target),
        ]
    )
    await _run(command)
    content = await asyncio.to_thread(target.read_bytes)
    label = program.entities[0].id if program.entities else "program"
    asset = Asset(
        owner_id=owner_id,
        project_id=project_id,
        shot_id=shot_id,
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
