import json
from pathlib import Path
from uuid import uuid4

import httpx
import pytest

from videoagent.config import Settings
from videoagent.providers.base import GenerationRequest
from videoagent.providers.comfyui import (
    ComfyUIAPIError,
    ComfyUINotConfigured,
    ComfyUIProvider,
    ComfyUIWorkflowError,
    WorkflowSpec,
    load_workflow_registry,
)
from videoagent.providers.factory import build_video_provider


def make_workflow() -> dict:
    return {
        "3": {"class_type": "KSampler", "inputs": {"seed": 0}},
        "5": {
            "class_type": "EmptyLatentVideo",
            "inputs": {"width": 0, "height": 0, "length": 0, "fps": 0},
        },
        "6": {"class_type": "CLIPTextEncode", "inputs": {"text": ""}},
        "7": {"class_type": "CLIPTextEncode", "inputs": {"text": ""}},
        "10": {"class_type": "LoadImage", "inputs": {"image": ""}},
        "11": {"class_type": "LoadVideo", "inputs": {"video": ""}},
        "9": {"class_type": "SaveAnimatedWEBP", "inputs": {"filename_prefix": "out"}},
    }


def spec(tmp_path, bindings=None) -> WorkflowSpec:
    path = tmp_path / "text2video.json"
    path.write_text(json.dumps(make_workflow()), encoding="utf-8")
    return WorkflowSpec(
        name="comfyui-video",
        workflow_path=path,
        bindings=bindings
        or {
            "prompt": ("6", "inputs", "text"),
            "negative_prompt": ("7", "inputs", "text"),
            "width": ("5", "inputs", "width"),
            "height": ("5", "inputs", "height"),
            "frames": ("5", "inputs", "length"),
            "fps": ("5", "inputs", "fps"),
            "seed": ("3", "inputs", "seed"),
            "reference_image": ("10", "inputs", "image"),
        },
    )


def request(**overrides):
    values = {
        "shot_id": uuid4(),
        "prompt": "A slow dolly through a neon alley",
        "duration_seconds": 5,
        "aspect_ratio": "9:16",
        "generation_mode": "image_to_video",
        "reference_image_paths": [],
    }
    values.update(overrides)
    return GenerationRequest(**values)


def provider(tmp_path, handler, **overrides):
    options = {
        "base_url": "https://comfy.example.com",
        "api_key": "test-key",
        "workflows": {"comfyui-video": spec(tmp_path)},
        "default_model": "comfyui-video",
        "transport": httpx.MockTransport(handler),
    }
    options.update(overrides)
    return ComfyUIProvider(**options)


def test_comfyui_requires_base_url():
    with pytest.raises(ComfyUINotConfigured):
        ComfyUIProvider(base_url=None)


@pytest.mark.unit
def test_workflow_registry_loads_bindings(tmp_path):
    workflow = tmp_path / "text2video.json"
    workflow.write_text(json.dumps(make_workflow()), encoding="utf-8")
    registry = tmp_path / "workflows.json"
    registry.write_text(
        json.dumps(
            {
                "comfyui-video": {
                    "workflow": "text2video.json",
                    "bindings": {"prompt": ["6", "inputs", "text"]},
                }
            }
        ),
        encoding="utf-8",
    )

    specs = load_workflow_registry(workflow_dir=tmp_path)

    assert specs["comfyui-video"].bindings["prompt"] == ("6", "inputs", "text")
    assert specs["comfyui-video"].workflow_path == workflow


@pytest.mark.unit
async def test_comfyui_uploads_reference_and_binds_workflow(tmp_path):
    image = tmp_path / "reference.png"
    image.write_bytes(b"\x89PNG\r\n\x1a\npayload")
    captured: dict[str, object] = {}

    def handler(request: httpx.Request) -> httpx.Response:
        if request.url.path == "/upload/image":
            captured["upload_key"] = request.headers.get("X-API-Key")
            return httpx.Response(
                200,
                json={"name": "reference.png", "subfolder": "", "type": "input"},
            )
        assert request.url.path == "/prompt"
        captured["body"] = json.loads(request.content)
        captured["prompt_key"] = request.headers.get("X-API-Key")
        return httpx.Response(200, json={"prompt_id": "prompt-1", "number": 1, "node_errors": {}})

    job = await provider(tmp_path, handler).submit(request(reference_image_paths=[str(image)]))

    assert job.status == "submitted"
    assert job.task_id == "prompt-1"
    assert captured["upload_key"] == "test-key"
    assert captured["prompt_key"] == "test-key"
    workflow = captured["body"]["prompt"]
    assert workflow["6"]["inputs"]["text"] == "A slow dolly through a neon alley"
    assert workflow["5"]["inputs"]["width"] == 720
    assert workflow["5"]["inputs"]["height"] == 1280
    assert workflow["5"]["inputs"]["length"] == 80
    assert workflow["5"]["inputs"]["fps"] == 16
    assert workflow["10"]["inputs"]["image"] == "reference.png"


@pytest.mark.unit
async def test_comfyui_status_materializes_video(tmp_path):
    video_bytes = b"\x00\x00\x00\x18ftypmp42"

    def handler(request: httpx.Request) -> httpx.Response:
        if request.url.path == "/history/prompt-1":
            return httpx.Response(
                200,
                json={
                    "prompt-1": {
                        "status": {"status_str": "success", "completed": True},
                        "outputs": {
                            "9": {
                                "gifs": [{"filename": "out.mp4", "subfolder": "", "type": "output"}]
                            }
                        },
                    }
                },
            )
        if request.url.path == "/view":
            return httpx.Response(200, content=video_bytes)
        raise AssertionError(request.url.path)

    job = await provider(tmp_path, handler).status("prompt-1")

    assert job.status == "succeeded"
    assert job.result_url and job.result_url.startswith("file://")
    path = job.result_url.removeprefix("file://")
    assert Path(path).read_bytes() == video_bytes  # noqa: ASYNC240


@pytest.mark.unit
async def test_comfyui_status_uses_queue_while_running(tmp_path):
    def handler(request: httpx.Request) -> httpx.Response:
        if request.url.path == "/history/prompt-2":
            return httpx.Response(200, json={})
        return httpx.Response(
            200,
            json={"queue_running": [[12, "prompt-2", {}, {}, {}]], "queue_pending": []},
        )

    job = await provider(tmp_path, handler).status("prompt-2")

    assert job.status == "running"


@pytest.mark.unit
async def test_comfyui_surfaces_rejected_workflow(tmp_path):
    def handler(request: httpx.Request) -> httpx.Response:
        return httpx.Response(
            200,
            json={"prompt_id": "prompt-3", "node_errors": {"6": "bad prompt"}},
        )

    with pytest.raises(ComfyUIAPIError, match="rejected"):
        await provider(tmp_path, handler).submit(request())


@pytest.mark.unit
def test_factory_builds_comfyui_provider(tmp_path):
    workflow = tmp_path / "text2video.json"
    workflow.write_text(json.dumps(make_workflow()), encoding="utf-8")
    (tmp_path / "workflows.json").write_text(
        json.dumps({"comfyui-video": {"workflow": "text2video.json"}}),
        encoding="utf-8",
    )
    settings = Settings(
        video_provider="comfyui",
        comfyui_base_url="https://comfy.example.com",
        comfyui_workflow_dir=str(tmp_path),
    )

    built = build_video_provider(settings)

    assert built.name == "comfyui"


@pytest.mark.unit
def test_factory_rejects_unregistered_workflow(tmp_path):
    settings = Settings(
        video_provider="comfyui",
        comfyui_base_url="https://comfy.example.com",
        comfyui_workflow_dir=str(tmp_path),
    )
    built = build_video_provider(settings)
    with pytest.raises(ComfyUIWorkflowError):
        import asyncio

        asyncio.run(built.submit(request()))


@pytest.mark.unit
async def test_comfyui_uploads_and_binds_control_video(tmp_path):
    control = tmp_path / "control.mp4"
    control.write_bytes(b"\x00\x00\x00\x18ftypmp42control")
    captured: dict[str, object] = {}

    def handler(request: httpx.Request) -> httpx.Response:
        if request.url.path == "/upload/image":
            return httpx.Response(
                200,
                json={"name": "control.mp4", "subfolder": "", "type": "input"},
            )
        assert request.url.path == "/prompt"
        captured["body"] = json.loads(request.content)
        return httpx.Response(200, json={"prompt_id": "prompt-control", "node_errors": {}})

    workflow_spec = WorkflowSpec(
        name="comfyui-video",
        workflow_path=tmp_path / "text2video.json",
        bindings={
            "prompt": ("6", "inputs", "text"),
            "control_video": ("11", "inputs", "video"),
        },
    )
    (tmp_path / "text2video.json").write_text(json.dumps(make_workflow()), encoding="utf-8")
    provider_instance = provider(
        tmp_path,
        handler,
        workflows={"comfyui-video": workflow_spec},
    )

    job = await provider_instance.submit(
        request(control_video_path=str(control))
    )

    assert job.status == "submitted"
    workflow = captured["body"]["prompt"]
    assert workflow["11"]["inputs"]["video"] == "control.mp4"
