#!/usr/bin/env python3
"""Generate a 45s Chloe host test clip and a right-top PiP composite.

Requires a workspace-scoped HappyWan endpoint, because HappyWan rejects the
regular DashScope domain:

    VIDEOAGENT_HAPPYWAN_BASE_URL=https://<workspace>.cn-hongkong.maas.aliyuncs.com
    VIDEOAGENT_HAPPYWAN_API_KEY=sk-...

The Chloe reference is the public asset already shipped with the demo page.
"""

from __future__ import annotations

import argparse
import asyncio
import os
import subprocess
from pathlib import Path
from uuid import uuid4

import httpx

from videoagent.providers.base import GenerationRequest
from videoagent.providers.happywan import HappyWanVideoProvider

IMAGE_URL = (
    "https://jerrylitech.github.io/VideoAgent/media/characters/"
    "chloe-lin/chloe-50.png"
)
PROMPT = (
    "Chloe Lin, the host of AI Breakfast, speaks directly to camera in a "
    "calm, warm medium close-up. She introduces today's five arXiv papers "
    "with natural hand gestures. Consistent face, tied-back dark hair, gray "
    "fitted t-shirt, blue studio background, soft key light, stable framing, "
    "no cuts, no text overlays, 16:9 broadcast studio."
)


async def generate(base_url: str, api_key: str, output: Path) -> Path:
    provider = HappyWanVideoProvider(
        api_key=api_key,
        base_url=base_url,
        model="happywan",
        resolution="720P",
        timeout_seconds=600,
    )
    request = GenerationRequest(
        shot_id=uuid4(),
        prompt=PROMPT,
        duration_seconds=45,
        aspect_ratio="16:9",
        generation_mode="image_to_video",
        model="happywan",
        reference_image_path=IMAGE_URL,
        resolution="720P",
    )
    job = await provider.submit(request)
    print(f"submitted: {job.task_id}", flush=True)
    for _ in range(360):
        await asyncio.sleep(10)
        job = await provider.status(job.task_id)
        print(f"status: {job.status}", flush=True)
        if job.status == "succeeded" and job.result_url:
            output.parent.mkdir(parents=True, exist_ok=True)
            async with httpx.AsyncClient(timeout=300) as client:
                response = await client.get(job.result_url)
                response.raise_for_status()
                output.write_bytes(response.content)
            return output
        if job.status in {"failed", "cancelled"}:
            raise SystemExit(f"HappyWan job failed: {job}")
    raise SystemExit("HappyWan job timed out after 60 minutes")


def make_pip(source: Path, output: Path, background: Path | None = None) -> Path:
    """Put Chloe in the upper-right of a 1920x1080 slide or placeholder."""
    if background is not None:
        inputs = [
            "-loop",
            "1",
            "-i",
            str(background),
            "-i",
            str(source),
        ]
        filters = (
            "[0:v]scale=1920:1080:force_original_aspect_ratio=decrease,"
            "pad=1920:1080:(ow-iw)/2:(oh-ih)/2,setsar=1[bg];"
            "[1:v]scale=480:270:force_original_aspect_ratio=decrease[pip];"
            "[bg][pip]overlay=W-w-60:60:shortest=1[out]"
        )
    else:
        inputs = [
            "-f",
            "lavfi",
            "-i",
            "color=c=0x11100d:s=1920x1080:r=24",
            "-i",
            str(source),
        ]
        filters = (
            "[1:v]scale=480:270:force_original_aspect_ratio=decrease[pip];"
            "[0:v][pip]overlay=W-w-60:60:shortest=1[out]"
        )
    subprocess.run(
        [
            "ffmpeg",
            "-y",
            *inputs,
            "-filter_complex",
            filters,
            "-map",
            "[out]",
            "-t",
            "45",
            "-r",
            "24",
            "-c:v",
            "libx264",
            "-pix_fmt",
            "yuv420p",
            "-map",
            "1:a?",
            "-c:a",
            "aac",
            "-b:a",
            "192k",
            str(output),
        ],
        check=True,
    )
    return output


def make_replacement(source: Path, output: Path, background: Path) -> Path:
    """Replace the AINews paper-image card, not merely overlay on top of it.

    ``background`` must be the slide rendered without its ``img.news`` node.
    The paper card is 420x260 at right:40/top:130; the 10px white frame is
    recreated around the 400x240 host video.
    """
    subprocess.run(
        [
            "ffmpeg",
            "-y",
            "-loop",
            "1",
            "-i",
            str(background),
            "-i",
            str(source),
            "-filter_complex",
            "[1:v]scale=400:240:force_original_aspect_ratio=increase,"
            "crop=400:240,pad=420:260:10:10:white[pip];"
            "[0:v][pip]overlay=1460:130:shortest=1[out]",
            "-map",
            "[out]",
            "-map",
            "1:a?",
            "-t",
            "45",
            "-r",
            "24",
            "-c:v",
            "libx264",
            "-pix_fmt",
            "yuv420p",
            "-c:a",
            "aac",
            "-b:a",
            "192k",
            str(output),
        ],
        check=True,
    )
    return output


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--base-url", default=os.getenv("VIDEOAGENT_HAPPYWAN_BASE_URL"))
    parser.add_argument("--api-key", default=os.getenv("VIDEOAGENT_HAPPYWAN_API_KEY"))
    parser.add_argument(
        "--output",
        type=Path,
        default=Path("docs/demo/media/chloe-host-45s.mp4"),
    )
    parser.add_argument(
        "--background",
        type=Path,
        default=None,
        help="Optional 16:9 slide used behind the upper-right PiP host.",
    )
    args = parser.parse_args()
    if not args.base_url or not args.api_key:
        raise SystemExit(
            "Set VIDEOAGENT_HAPPYWAN_BASE_URL and VIDEOAGENT_HAPPYWAN_API_KEY."
        )
    full = asyncio.run(generate(args.base_url, args.api_key, args.output))
    pip = args.output.with_name("chloe-host-pip-45s.mp4")
    if args.background:
        make_replacement(full, pip, args.background)
    else:
        make_pip(full, pip)
    print(f"full: {full}\npip: {pip}")


if __name__ == "__main__":
    main()
