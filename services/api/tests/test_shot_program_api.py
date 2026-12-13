import pytest

from tests.conftest import register


async def setup_shot(client):
    assert (await register(client)).status_code == 201
    project = (
        await client.post(
            "/api/v1/projects",
            json={"title": "Shot program", "brief": "Product rotation"},
        )
    ).json()
    storyboard = (
        await client.put(
            f"/api/v1/projects/{project['id']}/storyboard",
            json={
                "shots": [
                    {
                        "description": "Rotating product",
                        "prompt_en": "A product on a table",
                        "duration_seconds": 5,
                        "aspect_ratio": "16:9",
                        "generation_mode": "text_to_video",
                    }
                ]
            },
        )
    ).json()
    return project, storyboard["shots"][0]


def program(duration=5):
    return {
        "version": 1,
        "duration_seconds": duration,
        "entities": [
            {"id": "product", "name": "Red mug", "kind": "product"},
            {"id": "logo", "name": "Brand logo", "kind": "logo"},
        ],
        "actions": [
            {"target": "product", "kind": "rotate", "start": 0, "end": 4},
            {
                "target": "product",
                "kind": "translate",
                "start": 0,
                "end": 4,
                "params": {"dx": 120, "dy": 40},
            },
            {
                "target": "logo",
                "kind": "scale",
                "start": 1,
                "end": 4,
                "params": {"factor": 0.4},
            },
        ],
        "camera": {"movement": "static", "start": 0, "end": 5},
        "layers": {"order": ["product", "logo"]},
    }


@pytest.mark.api
async def test_shot_program_can_be_saved_and_lowered(client):
    project, shot = await setup_shot(client)
    path = (
        f"/api/v1/projects/{project['id']}/storyboard/shots/{shot['id']}/program"
    )
    saved = await client.put(path, json=program())
    assert saved.status_code == 200, saved.text
    assert saved.json()["program"]["entities"][0]["id"] == "product"

    loaded = await client.get(path)
    assert loaded.status_code == 200
    assert loaded.json()["program"]["layers"]["order"] == ["product", "logo"]

    lowered = await client.post(f"{path}/lower")
    assert lowered.status_code == 200, lowered.text
    body = lowered.json()
    assert "Red mug (product)" in body["prompt"]
    assert "rotate" in body["prompt"]
    assert body["supports_control_video"] is False
    assert "control preview only" in body["control_video_policy"]

    comfy = await client.post(f"{path}/lower?provider=comfyui")
    assert comfy.status_code == 200
    assert comfy.json()["supports_control_video"] is True
    assert comfy.json()["control_video_policy"] == "control-video"

    preview = await client.post(f"{path}/control-preview")
    assert preview.status_code == 201, preview.text
    assert preview.json()["filename"].endswith("-control-preview.mp4")
    content = await client.get(preview.json()["content_url"])
    assert content.status_code == 200
    assert content.headers["content-type"].startswith("video/mp4")
    assert len(content.content) > 1000
    assets = (
        await client.get(f"/api/v1/projects/{project['id']}/assets")
    ).json()["items"]
    preview_asset = next(
        item for item in assets if item["id"] == preview.json()["asset_id"]
    )
    assert preview_asset["shot_id"] == shot["id"]


@pytest.mark.api
async def test_shot_program_rejects_duration_and_unknown_targets(client):
    project, shot = await setup_shot(client)
    path = (
        f"/api/v1/projects/{project['id']}/storyboard/shots/{shot['id']}/program"
    )
    too_long = await client.put(path, json=program(duration=6))
    assert too_long.status_code == 422
    assert too_long.json()["error"]["code"] == "SHOT_PROGRAM_DURATION_INVALID"

    bad_target = program()
    bad_target["actions"][0]["target"] = "missing"
    rejected = await client.put(path, json=bad_target)
    assert rejected.status_code == 422


@pytest.mark.api
async def test_shot_program_templates_are_published(client):
    response = await client.get("/api/v1/shot-program-templates")
    assert response.status_code == 200
    templates = response.json()
    ids = {item["id"] for item in templates}
    assert {"product-rotation", "logo-intro", "text-card"} <= ids
    assert all(item["program"]["version"] == 1 for item in templates)
