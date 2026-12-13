"""Publish a rendered timeline through the existing AINews OAuth uploader."""

from __future__ import annotations

import asyncio
import os
import re
from pathlib import Path

from videoagent.errors import AppError


async def publish_to_youtube(
    *,
    video_path: Path,
    title: str,
    description: str,
    privacy: str = "private",
    thumbnail_path: Path | None = None,
    timeout_seconds: int = 1800,
) -> str:
    root = Path(os.environ.get("AINEWS_ROOT", "/Users/jerryli/AINews")).expanduser()  # noqa: ASYNC240
    uploader = root / "upload_youtube.py"
    if not uploader.is_file():
        raise AppError(
            status_code=503,
            code="YOUTUBE_UPLOADER_MISSING",
            message="The AINews YouTube uploader is not installed.",
        )
    command = [
        "uv",
        "run",
        "--with",
        "google-api-python-client",
        "--with",
        "google-auth-oauthlib",
        "--with",
        "google-auth-httplib2",
        "python",
        str(uploader),
        "--file",
        str(video_path),
        "--title",
        title[:100],
        "--description",
        description[:5000],
        "--privacy",
        privacy,
    ]
    if thumbnail_path is not None and thumbnail_path.is_file():  # noqa: ASYNC240
        command.extend(["--thumbnail", str(thumbnail_path)])
    process = await asyncio.create_subprocess_exec(
        *command,
        stdout=asyncio.subprocess.PIPE,
        stderr=asyncio.subprocess.PIPE,
    )
    try:
        stdout, stderr = await asyncio.wait_for(
            process.communicate(), timeout=timeout_seconds
        )
    except TimeoutError as exc:
        process.kill()
        await process.wait()
        raise AppError(
            status_code=504,
            code="YOUTUBE_UPLOAD_TIMEOUT",
            message="The YouTube upload timed out.",
        ) from exc
    output = stdout.decode("utf-8", errors="replace")
    errors = stderr.decode("utf-8", errors="replace")
    if process.returncode != 0:
        raise AppError(
            status_code=502,
            code="YOUTUBE_UPLOAD_FAILED",
            message=(errors or output)[-1600:],
        )
    match = re.search(r"https://youtu\.be/\S+", output)
    if match is None:
        raise AppError(
            status_code=502,
            code="YOUTUBE_UPLOAD_FAILED",
            message="The uploader returned no video URL.",
        )
    return match.group(0)
