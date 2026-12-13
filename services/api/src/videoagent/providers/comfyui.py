"""ComfyUI HTTP provider.

ComfyUI is an external, asynchronous renderer.  VideoAgent submits an allowlisted
API-format workflow, polls ``/history`` and materializes the produced file into
its own storage.  The browser never talks to ComfyUI directly.
"""

from __future__ import annotations

import copy
import hashlib
import json
import mimetypes
import tempfile
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any
from uuid import uuid4

import httpx

from videoagent.providers.base import CostEstimate, GenerationRequest, ProviderJob


class ComfyUIError(RuntimeError):
    """Base class for ComfyUI adapter failures."""


class ComfyUINotConfigured(ComfyUIError):
    """Raised when no ComfyUI server URL is configured."""


class ComfyUIAPIError(ComfyUIError):
    """Raised when ComfyUI rejects a request or returns malformed data."""


class ComfyUIWorkflowError(ComfyUIError):
    """Raised when a workflow or its parameter binding is invalid."""


@dataclass(frozen=True)
class WorkflowSpec:
    """An allowlisted API-format workflow and its parameter bindings."""

    name: str
    workflow_path: Path
    bindings: dict[str, tuple[str, ...]] = field(default_factory=dict)
    output_node: str | None = None


RATIO_SIZES: dict[str, tuple[int, int]] = {
    "21:9": (1680, 720),
    "16:9": (1280, 720),
    "9:16": (720, 1280),
    "1:1": (1024, 1024),
    "4:3": (960, 720),
    "3:4": (720, 960),
}

DEFAULT_BINDINGS: dict[str, tuple[str, ...]] = {
    "prompt": ("6", "inputs", "text"),
    "negative_prompt": ("7", "inputs", "text"),
    "width": ("5", "inputs", "width"),
    "height": ("5", "inputs", "height"),
    "frames": ("5", "inputs", "length"),
    "fps": ("5", "inputs", "fps"),
    "seed": ("3", "inputs", "seed"),
    "reference_image": ("10", "inputs", "image"),
}


def load_workflow_registry(
    *,
    workflow_dir: str | Path,
    registry_name: str = "workflows.json",
) -> dict[str, WorkflowSpec]:
    """Load ``workflows.json`` mapping model ids to API-format files."""
    directory = Path(workflow_dir).expanduser().resolve()
    registry_path = Path(registry_name).expanduser()
    if not registry_path.is_absolute():
        registry_path = directory / registry_path
    if not registry_path.is_file():
        return {}
    try:
        payload = json.loads(registry_path.read_text(encoding="utf-8"))
    except (OSError, ValueError) as exc:
        raise ComfyUIWorkflowError(f"Could not read {registry_path}: {exc}") from exc
    if not isinstance(payload, dict):
        raise ComfyUIWorkflowError("Workflow registry must be a JSON object.")
    specs: dict[str, WorkflowSpec] = {}
    for name, raw in payload.items():
        if not isinstance(raw, dict):
            raise ComfyUIWorkflowError(f"Workflow entry {name!r} must be an object.")
        workflow_name = raw.get("workflow")
        if not isinstance(workflow_name, str) or not workflow_name:
            raise ComfyUIWorkflowError(f"Workflow entry {name!r} needs a workflow file.")
        workflow_path = (directory / workflow_name).resolve()
        if not workflow_path.is_file():
            raise ComfyUIWorkflowError(f"Workflow file not found: {workflow_path}")
        bindings: dict[str, tuple[str, ...]] = {}
        raw_bindings = raw.get("bindings", DEFAULT_BINDINGS)
        if not isinstance(raw_bindings, dict):
            raise ComfyUIWorkflowError(f"Workflow entry {name!r} has invalid bindings.")
        for key, path in raw_bindings.items():
            if (
                not isinstance(path, (list, tuple))
                or not path
                or not all(isinstance(part, str) for part in path)
            ):
                raise ComfyUIWorkflowError(f"Binding {key!r} must be a non-empty string array.")
            bindings[str(key)] = tuple(path)
        output_node = raw.get("output_node")
        specs[str(name)] = WorkflowSpec(
            name=str(name),
            workflow_path=workflow_path,
            bindings=bindings,
            output_node=str(output_node) if output_node is not None else None,
        )
    return specs


class ComfyUIProvider:
    name = "comfyui"

    def __init__(
        self,
        *,
        base_url: str | None,
        api_key: str | None = None,
        api_key_header: str = "X-API-Key",
        workflows: dict[str, WorkflowSpec] | None = None,
        workflow_dir: str | Path = "./.data/comfyui-workflows",
        workflow_registry: str = "workflows.json",
        default_model: str = "comfyui-video",
        timeout_seconds: float = 900,
        upload_timeout_seconds: float = 120,
        credits_per_second: int = 2,
        default_fps: int = 16,
        default_negative_prompt: str = "",
        transport: httpx.AsyncBaseTransport | None = None,
    ) -> None:
        if not base_url:
            raise ComfyUINotConfigured("Set VIDEOAGENT_COMFYUI_BASE_URL to the ComfyUI server URL.")
        self._base_url = base_url.rstrip("/")
        self._api_key = api_key
        self._api_key_header = api_key_header
        self._workflows = workflows
        self._workflow_dir = workflow_dir
        self._workflow_registry = workflow_registry
        self._default_model = default_model
        self._timeout_seconds = timeout_seconds
        self._upload_timeout_seconds = upload_timeout_seconds
        self._credits_per_second = credits_per_second
        self._default_fps = default_fps
        self._default_negative_prompt = default_negative_prompt
        self._transport = transport
        self._downloaded: dict[str, Path] = {}

    async def estimate(self, request: GenerationRequest) -> CostEstimate:
        duration = min(30, max(1, request.duration_seconds))
        return CostEstimate(
            provider=self.name,
            credits=max(1, self._credits_per_second * duration),
            duration_seconds=duration,
        )

    def _registry(self) -> dict[str, WorkflowSpec]:
        if self._workflows is None:
            self._workflows = load_workflow_registry(
                workflow_dir=self._workflow_dir,
                registry_name=self._workflow_registry,
            )
        return self._workflows

    def _spec_for(self, request: GenerationRequest) -> WorkflowSpec:
        registry = self._registry()
        model = request.model or self._default_model
        spec = registry.get(model) or registry.get(self._default_model)
        if spec is None:
            raise ComfyUIWorkflowError(f"No ComfyUI workflow is registered for model {model!r}.")
        return spec

    def _headers(self) -> dict[str, str]:
        if not self._api_key:
            return {}
        return {self._api_key_header: self._api_key}

    async def _request(
        self,
        method: str,
        path: str,
        *,
        request_timeout: float | None = None,
        **kwargs: Any,
    ) -> httpx.Response:
        allow_statuses = kwargs.pop("allow_statuses", frozenset())
        try:
            async with httpx.AsyncClient(
                timeout=request_timeout or self._timeout_seconds,
                transport=self._transport,
            ) as client:
                response = await client.request(
                    method,
                    f"{self._base_url}{path}",
                    headers=self._headers(),
                    **kwargs,
                )
        except httpx.TimeoutException as exc:
            raise ComfyUIAPIError("ComfyUI request timed out.") from exc
        except httpx.HTTPError as exc:
            raise ComfyUIAPIError(f"ComfyUI request failed: {exc}") from exc
        if response.status_code >= 400 and response.status_code not in allow_statuses:
            raise ComfyUIAPIError(
                f"ComfyUI returned HTTP {response.status_code}: {response.text[:500]}"
            )
        return response

    async def _json(self, method: str, path: str, **kwargs: Any) -> dict[str, Any]:
        allow_statuses = kwargs.pop("allow_statuses", frozenset())
        response = await self._request(method, path, allow_statuses=allow_statuses, **kwargs)
        if not response.content:
            return {}
        try:
            payload = response.json()
        except ValueError as exc:
            raise ComfyUIAPIError("ComfyUI returned a non-JSON response.") from exc
        if not isinstance(payload, dict):
            raise ComfyUIAPIError("ComfyUI returned an unexpected response.")
        return payload

    async def _upload_image(self, path_value: str) -> str:
        path = Path(path_value).expanduser()  # noqa: ASYNC240
        if not path.is_file():
            raise ComfyUIWorkflowError(f"Reference image not found: {path_value}")
        mime = mimetypes.guess_type(path.name)[0] or "image/png"
        response = await self._request(
            "POST",
            "/upload/image",
            request_timeout=self._upload_timeout_seconds,
            files={"image": (path.name, path.read_bytes(), mime)},
            data={"overwrite": "true", "type": "input"},
        )
        try:
            payload = response.json()
        except ValueError as exc:
            raise ComfyUIAPIError("ComfyUI upload returned a non-JSON response.") from exc
        name = payload.get("name") if isinstance(payload, dict) else None
        if not isinstance(name, str) or not name:
            raise ComfyUIAPIError("ComfyUI did not return an uploaded image name.")
        subfolder = payload.get("subfolder")
        return f"{subfolder}/{name}" if isinstance(subfolder, str) and subfolder else name

    def _size(self, request: GenerationRequest) -> tuple[int, int]:
        width, height = RATIO_SIZES.get(request.aspect_ratio, RATIO_SIZES["16:9"])
        resolution = (request.resolution or "").lower()
        if resolution in {"1080", "1080p"}:
            width, height = (1920, 1080) if width >= height else (1080, 1920)
        return width, height

    async def _upload_control_video(self, path_value: str) -> str:
        """Upload a control video through ComfyUI's input endpoint."""
        return await self._upload_image(path_value)

    async def _build_workflow(
        self, request: GenerationRequest, spec: WorkflowSpec
    ) -> dict[str, Any]:
        try:
            workflow = json.loads(spec.workflow_path.read_text(encoding="utf-8"))
        except (OSError, ValueError) as exc:
            raise ComfyUIWorkflowError(f"Could not read {spec.workflow_path}: {exc}") from exc
        if not isinstance(workflow, dict):
            raise ComfyUIWorkflowError("ComfyUI workflow must be a JSON object.")
        workflow = copy.deepcopy(workflow)
        width, height = self._size(request)
        fps = self._default_fps
        frames = min(600, max(1, round(request.duration_seconds * fps)))
        references = list(request.reference_image_paths)
        if not references and request.reference_image_path:
            references = [request.reference_image_path]
        reference_name = await self._upload_image(references[0]) if references else ""
        control_video_name = ""
        if request.control_video_path and "control_video" in spec.bindings:
            control_video_name = await self._upload_control_video(
                request.control_video_path
            )
        values: dict[str, Any] = {
            "prompt": request.prompt,
            "negative_prompt": self._default_negative_prompt,
            "width": width,
            "height": height,
            "frames": frames,
            "fps": fps,
            "seed": int(
                hashlib.sha256(f"{request.shot_id}:{request.prompt}".encode()).hexdigest()[:8],
                16,
            ),
            "reference_image": reference_name,
            "control_video": control_video_name,
            "duration_seconds": request.duration_seconds,
            "aspect_ratio": request.aspect_ratio,
            "task_type": request.task_type,
        }
        for key, path in spec.bindings.items():
            if key not in values:
                raise ComfyUIWorkflowError(f"Unsupported workflow binding: {key!r}")
            if key in {"reference_image", "control_video"} and not values[key]:
                continue
            node_id, *field_path = path
            node = workflow.get(node_id)
            if not isinstance(node, dict):
                raise ComfyUIWorkflowError(f"Workflow node {node_id!r} is missing.")
            target: Any = node
            for part in field_path[:-1]:
                if not isinstance(target, dict) or part not in target:
                    raise ComfyUIWorkflowError(f"Workflow path {'.'.join(path)!r} is invalid.")
                target = target[part]
            if not field_path or not isinstance(target, dict):
                raise ComfyUIWorkflowError(f"Workflow path {'.'.join(path)!r} is invalid.")
            target[field_path[-1]] = values[key]
        return workflow

    async def submit(self, request: GenerationRequest) -> ProviderJob:
        spec = self._spec_for(request)
        workflow = await self._build_workflow(request, spec)
        payload = await self._json(
            "POST",
            "/prompt",
            json={"prompt": workflow, "client_id": f"videoagent-{uuid4()}"},
        )
        errors = payload.get("node_errors")
        if errors:
            raise ComfyUIAPIError(f"ComfyUI rejected the workflow: {errors}")
        prompt_id = payload.get("prompt_id")
        if not isinstance(prompt_id, str) or not prompt_id:
            raise ComfyUIAPIError("ComfyUI did not return a prompt_id.")
        return ProviderJob(provider=self.name, task_id=prompt_id, status="submitted")

    def _first_video(self, entry: dict[str, Any]) -> dict[str, Any] | None:
        outputs = entry.get("outputs")
        if not isinstance(outputs, dict):
            return None
        for node in outputs.values():
            if not isinstance(node, dict):
                continue
            for key in ("gifs", "videos", "images", "video"):
                items = node.get(key)
                if not isinstance(items, list):
                    continue
                for item in items:
                    if not isinstance(item, dict):
                        continue
                    filename = item.get("filename")
                    if isinstance(filename, str) and filename.lower().endswith(
                        (".mp4", ".webm", ".gif")
                    ):
                        return item
        return None

    async def _download(self, task_id: str, item: dict[str, Any]) -> str:
        cached = self._downloaded.get(task_id)
        if cached and cached.is_file():
            return f"file://{cached}"
        filename = item.get("filename")
        if not isinstance(filename, str):
            raise ComfyUIAPIError("ComfyUI output has no filename.")
        suffix = Path(filename).suffix or ".mp4"
        response = await self._request(
            "GET",
            "/view",
            params={
                "filename": filename,
                "subfolder": item.get("subfolder", ""),
                "type": item.get("type", "output"),
            },
        )
        directory = Path(tempfile.mkdtemp(prefix="videoagent-comfyui-"))
        target = directory / f"{task_id}{suffix}"
        target.write_bytes(response.content)
        self._downloaded[task_id] = target
        return f"file://{target}"

    async def status(self, task_id: str) -> ProviderJob:
        history = await self._json("GET", f"/history/{task_id}", allow_statuses={404})
        entry = history.get(task_id)
        if isinstance(entry, dict):
            status = entry.get("status")
            status_str = status.get("status_str") if isinstance(status, dict) else None
            if status_str == "error":
                return ProviderJob(provider=self.name, task_id=task_id, status="failed")
            if isinstance(status, dict) and status.get("completed") is False:
                return ProviderJob(provider=self.name, task_id=task_id, status="running")
            item = self._first_video(entry)
            if item is not None:
                url = await self._download(task_id, item)
                return ProviderJob(
                    provider=self.name,
                    task_id=task_id,
                    status="succeeded",
                    result_url=url,
                )
            if status_str in {"success", None} and entry.get("outputs"):
                return ProviderJob(provider=self.name, task_id=task_id, status="failed")

        queue = await self._json("GET", "/queue")
        running = queue.get("queue_running")
        pending = queue.get("queue_pending")
        if isinstance(running, list) and any(task_id in str(item) for item in running):
            return ProviderJob(provider=self.name, task_id=task_id, status="running")
        if isinstance(pending, list) and any(task_id in str(item) for item in pending):
            return ProviderJob(provider=self.name, task_id=task_id, status="queued")
        return ProviderJob(provider=self.name, task_id=task_id, status="failed")
