import pytest

from tests.conftest import register


async def setup_project(client) -> dict:
    assert (await register(client)).status_code == 201
    project = (
        await client.post(
            "/api/v1/projects",
            json={"title": "Build manifest film", "brief": "A short film"},
        )
    ).json()
    storyboard = (
        await client.put(
            f"/api/v1/projects/{project['id']}/storyboard",
            json={
                "shots": [
                    {
                        "description": "Opening",
                        "prompt_en": "Opening shot",
                        "duration_seconds": 5,
                        "aspect_ratio": "16:9",
                        "generation_mode": "text_to_video",
                    },
                    {
                        "description": "Close",
                        "prompt_en": "Closing shot",
                        "duration_seconds": 3,
                        "aspect_ratio": "9:16",
                        "generation_mode": "text_to_video",
                    },
                ]
            },
        )
    ).json()
    return {"project": project, "storyboard": storyboard}


@pytest.mark.api
async def test_build_manifest_captures_project_seq_and_shot_cache_keys(client):
    data = await setup_project(client)
    project = data["project"]

    created = await client.post(f"/api/v1/projects/{project['id']}/builds")
    assert created.status_code == 201
    build = created.json()
    assert build["status"] == "planned"
    assert build["project_seq"] == 2
    assert build["storyboard_version"] == 1
    assert [shot["index"] for shot in build["manifest"]["shots"]] == [0, 1]
    keys = [shot["cache_key"] for shot in build["manifest"]["shots"]]
    assert len(set(keys)) == 2

    listed = await client.get(f"/api/v1/projects/{project['id']}/builds")
    assert listed.status_code == 200
    assert [item["id"] for item in listed.json()["items"]] == [build["id"]]

    fetched = await client.get(f"/api/v1/projects/{project['id']}/builds/{build['id']}")
    assert fetched.status_code == 200
    assert fetched.json()["manifest"] == build["manifest"]


@pytest.mark.api
async def test_build_cache_key_changes_after_shot_edit(client):
    data = await setup_project(client)
    project = data["project"]
    shot_id = data["storyboard"]["shots"][0]["id"]

    before = (await client.post(f"/api/v1/projects/{project['id']}/builds")).json()
    await client.patch(
        f"/api/v1/projects/{project['id']}/storyboard/shots/{shot_id}",
        json={"prompt_en": "Opening shot, revised"},
    )
    after = (await client.post(f"/api/v1/projects/{project['id']}/builds")).json()

    before_key = before["manifest"]["shots"][0]["cache_key"]
    after_key = after["manifest"]["shots"][0]["cache_key"]
    assert before_key != after_key
    assert before["manifest"]["shots"][1]["cache_key"] == after["manifest"]["shots"][1]["cache_key"]



@pytest.mark.api
async def test_planned_build_executes_into_artifacts(client):
    data = await setup_project(client)
    project = data["project"]
    build = (await client.post(f"/api/v1/projects/{project['id']}/builds")).json()

    executed = await client.post(
        f"/api/v1/projects/{project['id']}/builds/{build['id']}/execute",
        json={"approved": True},
    )
    assert executed.status_code == 200
    body = executed.json()
    assert body["status"] == "succeeded"
    assert len(body["manifest"]["artifacts"]) == 2
    assert all(item["checksum"] for item in body["manifest"]["artifacts"])



@pytest.mark.api
async def test_build_artifact_can_be_downloaded(client):
    data = await setup_project(client)
    project = data["project"]
    build = (await client.post(f"/api/v1/projects/{project['id']}/builds")).json()
    executed = (
        await client.post(
            f"/api/v1/projects/{project['id']}/builds/{build['id']}/execute",
            json={"approved": True},
        )
    ).json()
    artifact_id = executed["manifest"]["artifacts"][0]["artifact_id"]

    response = await client.get(
        f"/api/v1/projects/{project['id']}/builds/{build['id']}/artifacts/{artifact_id}"
    )
    assert response.status_code == 200
    assert response.headers["content-type"] == "video/mp4"
    assert len(response.content) > 0



@pytest.mark.api
async def test_build_execution_requires_explicit_approval(client):
    data = await setup_project(client)
    project = data["project"]
    build = (await client.post(f"/api/v1/projects/{project['id']}/builds")).json()

    response = await client.post(
        f"/api/v1/projects/{project['id']}/builds/{build['id']}/execute",
        json={"approved": False},
    )
    assert response.status_code == 409
    assert response.json()["error"]["code"] == "BUILD_APPROVAL_REQUIRED"


@pytest.mark.api
async def test_build_preview_lists_shots_and_artifacts(client):
    data = await setup_project(client)
    project = data["project"]
    build = (await client.post(f"/api/v1/projects/{project['id']}/builds")).json()
    await client.post(
        f"/api/v1/projects/{project['id']}/builds/{build['id']}/execute",
        json={"approved": True},
    )

    response = await client.get(
        f"/api/v1/projects/{project['id']}/builds/{build['id']}/preview"
    )
    assert response.status_code == 200
    assert "Build preview" in response.text
    assert "Download MP4" in response.text
    assert response.text.count("Download MP4") == 2



@pytest.mark.api
async def test_second_build_reuses_cached_artifacts_without_provider_calls(client):
    data = await setup_project(client)
    project = data["project"]
    first = (await client.post(f"/api/v1/projects/{project['id']}/builds")).json()
    first_result = (
        await client.post(
            f"/api/v1/projects/{project['id']}/builds/{first['id']}/execute",
            json={"approved": True},
        )
    ).json()
    assert all(item["cache_hit"] is False for item in first_result["manifest"]["artifacts"])

    credits_before = (await client.get("/api/v1/credits")).json()["credits"]
    second = (await client.post(f"/api/v1/projects/{project['id']}/builds")).json()
    second_result = (
        await client.post(
            f"/api/v1/projects/{project['id']}/builds/{second['id']}/execute",
            json={"approved": True},
        )
    ).json()
    credits_after = (await client.get("/api/v1/credits")).json()["credits"]

    assert all(item["cache_hit"] is True for item in second_result["manifest"]["artifacts"])
    assert credits_after == credits_before


@pytest.mark.api
async def test_editing_one_shot_invalidates_only_that_cache_key(client):
    data = await setup_project(client)
    project = data["project"]
    first = (await client.post(f"/api/v1/projects/{project['id']}/builds")).json()
    await client.post(
        f"/api/v1/projects/{project['id']}/builds/{first['id']}/execute",
        json={"approved": True},
    )

    shot_id = data["storyboard"]["shots"][0]["id"]
    await client.patch(
        f"/api/v1/projects/{project['id']}/storyboard/shots/{shot_id}",
        json={"prompt_en": "Opening shot, revised"},
    )
    second = (await client.post(f"/api/v1/projects/{project['id']}/builds")).json()
    result = (
        await client.post(
            f"/api/v1/projects/{project['id']}/builds/{second['id']}/execute",
            json={"approved": True},
        )
    ).json()
    hits = [item["cache_hit"] for item in result["manifest"]["artifacts"]]
    assert hits == [False, True]



@pytest.mark.api
async def test_force_regenerate_bypasses_cache_for_one_shot(client):
    data = await setup_project(client)
    project = data["project"]
    first = (await client.post(f"/api/v1/projects/{project['id']}/builds")).json()
    await client.post(
        f"/api/v1/projects/{project['id']}/builds/{first['id']}/execute",
        json={"approved": True},
    )

    second = (await client.post(f"/api/v1/projects/{project['id']}/builds")).json()
    forced = await client.post(
        f"/api/v1/projects/{project['id']}/builds/{second['id']}/execute",
        json={
            "approved": True,
            "regenerate_shot_ids": [data["storyboard"]["shots"][1]["id"]],
        },
    )
    artifacts = forced.json()["manifest"]["artifacts"]
    assert [item["cache_hit"] for item in artifacts] == [True, False]


@pytest.mark.api
async def test_build_diff_compares_manifest_cache_keys(client):
    data = await setup_project(client)
    project = data["project"]
    first = (await client.post(f"/api/v1/projects/{project['id']}/builds")).json()
    await client.post(
        f"/api/v1/projects/{project['id']}/builds/{first['id']}/execute",
        json={"approved": True},
    )
    shot_id = data["storyboard"]["shots"][0]["id"]
    await client.patch(
        f"/api/v1/projects/{project['id']}/storyboard/shots/{shot_id}",
        json={"prompt_en": "Opening shot, revised"},
    )
    second = (await client.post(f"/api/v1/projects/{project['id']}/builds")).json()
    await client.post(
        f"/api/v1/projects/{project['id']}/builds/{second['id']}/execute",
        json={"approved": True},
    )

    response = await client.get(
        f"/api/v1/projects/{project['id']}/builds/{second['id']}/diff",
        params={"against": first["id"]},
    )
    assert response.status_code == 200
    body = response.json()
    assert len(body["changed"]) == 1
    assert len(body["unchanged"]) == 1
    assert body["cache_hits"] == 1
    assert body["provider_calls"] == 1



@pytest.mark.api
async def test_build_preview_shows_diff_and_regenerate_controls(client):
    data = await setup_project(client)
    project = data["project"]
    first = (await client.post(f"/api/v1/projects/{project['id']}/builds")).json()
    await client.post(
        f"/api/v1/projects/{project['id']}/builds/{first['id']}/execute",
        json={"approved": True},
    )
    shot_id = data["storyboard"]["shots"][0]["id"]
    await client.patch(
        f"/api/v1/projects/{project['id']}/storyboard/shots/{shot_id}",
        json={"prompt_en": "Opening shot, revised"},
    )
    second = (await client.post(f"/api/v1/projects/{project['id']}/builds")).json()
    await client.post(
        f"/api/v1/projects/{project['id']}/builds/{second['id']}/execute",
        json={"approved": True},
    )

    preview = await client.get(
        f"/api/v1/projects/{project['id']}/builds/{second['id']}/preview"
    )
    assert preview.status_code == 200
    assert "Build diff" in preview.text
    assert "Changed: <strong>1</strong>" in preview.text
    assert "Regenerate" in preview.text
    assert "regenerate(" in preview.text


@pytest.mark.unit
def test_execution_cache_key_includes_provider_model_and_references():
    from videoagent.models import Asset
    from videoagent.providers.mock import MockVideoProvider
    from videoagent.services.project_builds import _execution_cache_key

    provider = MockVideoProvider()
    first = _execution_cache_key(
        content_key="same",
        provider=provider,
        model="model-a",
        references=[],
    )
    second = _execution_cache_key(
        content_key="same",
        provider=provider,
        model="model-b",
        references=[],
    )
    reference = Asset(checksum="sha256:reference")
    third = _execution_cache_key(
        content_key="same",
        provider=provider,
        model="model-a",
        references=[reference],
    )
    assert first != second
    assert first != third


@pytest.mark.unit
def test_project_model_override_is_used_for_cache_and_request():
    from videoagent.config import Settings
    from videoagent.models import Project
    from videoagent.providers.wanx import WanxVideoProvider
    from videoagent.services.project_builds import _project_model

    provider = WanxVideoProvider(api_key="test-key", model="wan2.6-t2v")
    project = Project(title="Model override", brief="Wanx/Wan 2.7 · cinematic")

    model, source = _project_model(project, provider=provider, settings=Settings())

    assert source == "project"
    assert model == "wan2.7-t2v"


@pytest.mark.api
async def test_visual_program_changes_only_that_shot_cache_key(client):
    data = await setup_project(client)
    project = data["project"]
    shot_id = data["storyboard"]["shots"][0]["id"]

    before = (await client.post(f"/api/v1/projects/{project['id']}/builds")).json()
    program = {
        "version": 1,
        "duration_seconds": 5,
        "entities": [{"id": "product", "name": "Red mug", "kind": "product"}],
        "actions": [
            {"target": "product", "kind": "translate", "start": 0, "end": 4}
        ],
        "camera": {"movement": "static", "start": 0, "end": 5},
        "layers": {"order": ["product"]},
    }
    saved = await client.put(
        f"/api/v1/projects/{project['id']}/storyboard/shots/{shot_id}/program",
        json=program,
    )
    assert saved.status_code == 200
    after = (await client.post(f"/api/v1/projects/{project['id']}/builds")).json()

    assert after["manifest"]["shots"][0]["visual_program"]
    assert after["manifest"]["shots"][0]["cache_key"] != before["manifest"]["shots"][0]["cache_key"]
    assert after["manifest"]["shots"][1]["cache_key"] == before["manifest"]["shots"][1]["cache_key"]
