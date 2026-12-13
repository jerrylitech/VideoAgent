import pytest

from tests.conftest import register


async def setup_project(client):
    assert (await register(client)).status_code == 201
    project = (
        await client.post(
            "/api/v1/projects",
            json={"title": "Timeline film", "brief": "A two shot film"},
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
                    }
                ]
            },
        )
    ).json()
    return project, storyboard


@pytest.mark.api
async def test_timeline_is_created_from_storyboard_and_can_be_updated(client):
    project, storyboard = await setup_project(client)
    shot = storyboard["shots"][0]

    response = await client.get(f"/api/v1/projects/{project['id']}/timeline")
    assert response.status_code == 200
    timeline = response.json()
    assert timeline["version"] == 1
    assert timeline["spec"]["tracks"][0]["clips"][0]["source"] == {
        "type": "generated",
        "shot_id": shot["id"],
    }
    assert timeline["checksum"]

    spec = {
        "version": 1,
        "canvas": {"width": 1280, "height": 720, "fps": 30},
        "tracks": [
            {
                "id": "video-main",
                "type": "video",
                "clips": [
                    {
                        "id": "opening",
                        "start": 0,
                        "duration": 5,
                        "source": {"type": "generated", "shot_id": shot["id"]},
                    }
                ],
            },
            {
                "id": "titles",
                "type": "overlay",
                "clips": [
                    {
                        "id": "title",
                        "start": 0,
                        "duration": 3,
                        "source": {"type": "text", "text": "AI Breakfast"},
                    }
                ],
            },
        ],
    }
    updated = await client.put(
        f"/api/v1/projects/{project['id']}/timeline",
        json={"spec": spec, "expected_version": 1},
    )
    assert updated.status_code == 200
    body = updated.json()
    assert body["version"] == 2
    assert len(body["spec"]["tracks"]) == 2
    assert body["checksum"] != timeline["checksum"]

    stale = await client.put(
        f"/api/v1/projects/{project['id']}/timeline",
        json={"spec": spec, "expected_version": 1},
    )
    assert stale.status_code == 409


@pytest.mark.api
async def test_timeline_rejects_shot_outside_project(client):
    project, _ = await setup_project(client)
    spec = {
        "version": 1,
        "tracks": [
            {
                "id": "video-main",
                "type": "video",
                "clips": [
                    {
                        "id": "outside",
                        "start": 0,
                        "duration": 3,
                        "source": {
                            "type": "generated",
                            "shot_id": "00000000-0000-0000-0000-000000000001",
                        },
                    }
                ],
            }
        ],
    }
    response = await client.put(
        f"/api/v1/projects/{project['id']}/timeline",
        json={"spec": spec},
    )
    assert response.status_code == 422
    assert response.json()["error"]["code"] == "TIMELINE_SHOT_NOT_FOUND"


@pytest.mark.api
async def test_timeline_renders_text_cards_to_an_export_asset(client):
    project, _ = await setup_project(client)
    spec = {
        "version": 1,
        "canvas": {"width": 640, "height": 360, "fps": 24},
        "tracks": [
            {
                "id": "video-main",
                "type": "video",
                "clips": [
                    {
                        "id": "title-card",
                        "start": 0,
                        "duration": 1,
                        "source": {"type": "text", "text": "AI Breakfast"},
                    }
                ],
            }
        ],
    }
    updated = await client.put(
        f"/api/v1/projects/{project['id']}/timeline",
        json={"spec": spec},
    )
    assert updated.status_code == 200
    rendered = await client.post(f"/api/v1/projects/{project['id']}/timeline/render")
    assert rendered.status_code == 201
    payload = rendered.json()
    assert payload["filename"].startswith("Timeline film-timeline-")
    content = await client.get(payload["content_url"])
    assert content.status_code == 200
    assert content.headers["content-type"].startswith("video/mp4")
    assert len(content.content) > 1000

    manifest = await client.get(f"/api/v1/projects/{project['id']}/timeline/manifest")
    assert manifest.status_code == 200
    manifest_body = manifest.json()
    assert manifest_body["output_cache_key"]
    assert any(node["kind"] == "output" for node in manifest_body["nodes"])

    review = await client.post(f"/api/v1/projects/{project['id']}/timeline/review")
    assert review.status_code == 200, review.text
    review_body = review.json()
    assert review_body["duration_seconds"] is not None
    assert all(check["status"] != "fail" for check in review_body["checks"])

    cached = await client.post(f"/api/v1/projects/{project['id']}/timeline/render")
    assert cached.status_code == 201
    assert cached.json()["asset_id"] == payload["asset_id"]

    publish_check = await client.get(
        f"/api/v1/projects/{project['id']}/timeline/publish-check"
    )
    assert publish_check.status_code == 200
    assert publish_check.json()["ready"] is True
    assert publish_check.json()["publishable"] is False

    blocked = await client.post(
        f"/api/v1/projects/{project['id']}/timeline/publish",
        json={"confirm": True},
    )
    assert blocked.status_code == 409
    assert blocked.json()["error"]["code"] == "TIMELINE_PUBLISH_BLOCKED"

    state = await client.get(
        f"/api/v1/projects/{project['id']}/timeline/review-state"
    )
    assert state.status_code == 200
    assert state.json()["status"] == "draft"
    approved = await client.put(
        f"/api/v1/projects/{project['id']}/timeline/review-state",
        json={"status": "approved", "note": "Looks good"},
    )
    assert approved.status_code == 200
    published = await client.post(
        f"/api/v1/projects/{project['id']}/timeline/publish",
        json={"confirm": True},
    )
    assert published.status_code == 200, published.text
    assert published.json()["status"] == "handoff_ready"

    preview_share = await client.post(
        f"/api/v1/projects/{project['id']}/timeline/preview/share"
    )
    assert preview_share.status_code == 201, preview_share.text
    shared = await client.get(preview_share.json()["share_url"])
    assert shared.status_code == 200
    assert len(shared.content) > 1000

    preview = await client.post(f"/api/v1/projects/{project['id']}/timeline/preview")
    assert preview.status_code == 201, preview.text
    assert preview.json()["filename"].endswith("-preview.mp4")
    preview_cached = await client.post(f"/api/v1/projects/{project['id']}/timeline/preview")
    assert preview_cached.status_code == 201
    assert preview_cached.json()["asset_id"] == preview.json()["asset_id"]

    regenerated = await client.post(
        f"/api/v1/projects/{project['id']}/timeline/clips/title-card/regenerate"
    )
    assert regenerated.status_code == 201, regenerated.text
    assert regenerated.json()["asset_id"] != payload["asset_id"]


@pytest.mark.api
async def test_timeline_renders_image_overlay_and_audio(client):
    import base64
    import io
    import wave

    project, _ = await setup_project(client)

    # A valid 1x1 PNG and 1-second silent WAV are enough to exercise the
    # image-overlay and audio-mix branches of the renderer.
    png = base64.b64decode(
        "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk"
        "+A8AAQUBAScY42YAAAAASUVORK5CYII="
    )
    image = await client.post(
        f"/api/v1/projects/{project['id']}/assets",
        files={"file": ("logo.png", png, "image/png")},
    )
    assert image.status_code == 201

    audio_buffer = io.BytesIO()
    with wave.open(audio_buffer, "wb") as wav:
        wav.setnchannels(1)
        wav.setsampwidth(2)
        wav.setframerate(8000)
        wav.writeframes(b"\x00\x00" * 8000)
    audio = await client.post(
        f"/api/v1/projects/{project['id']}/assets",
        files={"file": ("voice.wav", audio_buffer.getvalue(), "audio/wav")},
    )
    assert audio.status_code == 201

    spec = {
        "version": 1,
        "canvas": {"width": 320, "height": 180, "fps": 24},
        "tracks": [
            {
                "id": "video-main",
                "type": "video",
                "clips": [
                    {
                        "id": "card",
                        "start": 0,
                        "duration": 1,
                        "source": {"type": "text", "text": "Mixed media"},
                    }
                ],
            },
            {
                "id": "logo",
                "type": "overlay",
                "clips": [
                    {
                        "id": "logo-clip",
                        "start": 0,
                        "duration": 1,
                        "source": {
                            "type": "asset",
                            "asset_id": image.json()["id"],
                        },
                        "transform": {
                            "x": 10,
                            "y": 10,
                            "width": 64,
                            "height": 64,
                            "opacity": 0.8,
                        },
                    }
                ],
            },
            {
                "id": "voice",
                "type": "audio",
                "clips": [
                    {
                        "id": "voice-clip",
                        "start": 0,
                        "duration": 1,
                        "source": {
                            "type": "asset",
                            "asset_id": audio.json()["id"],
                        },
                        "gain_db": -6,
                    },
                    {
                        "id": "music-clip",
                        "start": 0,
                        "duration": 1,
                        "source": {
                            "type": "music",
                            "track_id": "beautiful-dream",
                        },
                        "gain_db": -18,
                    },
                ],
            },
        ],
    }
    updated = await client.put(
        f"/api/v1/projects/{project['id']}/timeline",
        json={"spec": spec},
    )
    assert updated.status_code == 200
    rendered = await client.post(f"/api/v1/projects/{project['id']}/timeline/render")
    assert rendered.status_code == 201, rendered.text
    payload = rendered.json()
    content = await client.get(payload["content_url"])
    assert content.status_code == 200
    assert content.headers["content-type"].startswith("video/mp4")
    assert len(content.content) > 1000


@pytest.mark.api
async def test_timeline_manifest_diff_tracks_changes(client):
    project, _ = await setup_project(client)
    timeline = await client.get(f"/api/v1/projects/{project['id']}/timeline")
    assert timeline.status_code == 200

    first = await client.get(f"/api/v1/projects/{project['id']}/timeline/manifest")
    assert first.status_code == 200
    assert first.json()["nodes"]

    spec = {
        "version": 1,
        "canvas": {"width": 640, "height": 360, "fps": 24},
        "tracks": [
            {
                "id": "video-main",
                "type": "video",
                "clips": [
                    {
                        "id": "title-card",
                        "start": 0,
                        "duration": 1,
                        "source": {"type": "text", "text": "A new cut"},
                    }
                ],
            }
        ],
    }
    updated = await client.put(
        f"/api/v1/projects/{project['id']}/timeline",
        json={"spec": spec},
    )
    assert updated.status_code == 200
    second = await client.get(f"/api/v1/projects/{project['id']}/timeline/manifest")
    assert second.status_code == 200

    diff = await client.get(f"/api/v1/projects/{project['id']}/timeline/manifest/diff")
    assert diff.status_code == 200, diff.text
    body = diff.json()
    assert body["before"] != body["after"]
    assert body["changed"] or body["added"] or body["removed"]


@pytest.mark.api
async def test_timeline_reuses_normalized_video_clip_cache(client, app):
    import subprocess
    from pathlib import Path

    project, _ = await setup_project(client)
    source = Path(app.state.settings.media_dir) / "fixture.mp4"
    source.parent.mkdir(parents=True, exist_ok=True)
    subprocess.run(  # noqa: ASYNC221
        [
            app.state.settings.ffmpeg_command,
            "-y",
            "-f",
            "lavfi",
            "-i",
            "color=c=red:s=320x180:r=24:d=1",
            "-an",
            "-c:v",
            "libx264",
            "-pix_fmt",
            "yuv420p",
            str(source),
        ],
        check=True,
        capture_output=True,
    )
    uploaded = await client.post(
        f"/api/v1/projects/{project['id']}/assets",
        files={"file": ("clip.mp4", source.read_bytes(), "video/mp4")},
    )
    assert uploaded.status_code == 201

    spec = {
        "version": 1,
        "canvas": {"width": 320, "height": 180, "fps": 24},
        "tracks": [
            {
                "id": "video-main",
                "type": "video",
                "clips": [
                    {
                        "id": "uploaded",
                        "start": 0,
                        "duration": 1,
                        "source": {"type": "asset", "asset_id": uploaded.json()["id"]},
                    }
                ],
            }
        ],
    }
    assert (
        await client.put(
            f"/api/v1/projects/{project['id']}/timeline",
            json={"spec": spec},
        )
    ).status_code == 200
    first = await client.post(f"/api/v1/projects/{project['id']}/timeline/render")
    assert first.status_code == 201, first.text
    cache_files = sorted(Path(app.state.settings.media_dir, "timeline-cache").glob("*.mp4"))  # noqa: ASYNC240
    assert cache_files
    before_mtime = {path.name: path.stat().st_mtime_ns for path in cache_files}

    spec["tracks"].append(
        {
            "id": "overlay-text",
            "type": "overlay",
            "clips": [
                {
                    "id": "caption",
                    "start": 0,
                    "duration": 1,
                    "source": {"type": "text", "text": "cache test"},
                }
            ],
        }
    )
    assert (
        await client.put(
            f"/api/v1/projects/{project['id']}/timeline",
            json={"spec": spec},
        )
    ).status_code == 200
    second = await client.post(f"/api/v1/projects/{project['id']}/timeline/render")
    assert second.status_code == 201, second.text
    assert second.json()["asset_id"] != first.json()["asset_id"]
    after_mtime = {
        path.name: path.stat().st_mtime_ns
        for path in Path(app.state.settings.media_dir, "timeline-cache").glob("*.mp4")  # noqa: ASYNC240
    }
    assert before_mtime == after_mtime


@pytest.mark.api
async def test_timeline_comments_can_be_created_and_resolved(client):
    project, _ = await setup_project(client)
    timeline = await client.get(f"/api/v1/projects/{project['id']}/timeline")
    assert timeline.status_code == 200
    clip_id = timeline.json()["spec"]["tracks"][0]["clips"][0]["id"]

    created = await client.post(
        f"/api/v1/projects/{project['id']}/timeline/comments",
        json={"body": "Please trim this clip.", "clip_id": clip_id},
    )
    assert created.status_code == 201, created.text
    comment = created.json()
    assert comment["resolved"] is False

    listed = await client.get(f"/api/v1/projects/{project['id']}/timeline/comments")
    assert listed.status_code == 200
    assert [item["id"] for item in listed.json()] == [comment["id"]]

    resolved = await client.patch(
        f"/api/v1/projects/{project['id']}/timeline/comments/{comment['id']}",
        json={"resolved": True},
    )
    assert resolved.status_code == 200
    assert resolved.json()["resolved"] is True

    missing_clip = await client.post(
        f"/api/v1/projects/{project['id']}/timeline/comments",
        json={"body": "Bad target", "clip_id": "missing"},
    )
    assert missing_clip.status_code == 404


@pytest.mark.api
async def test_timeline_publish_gate_blocks_unresolved_comments(client):
    project, _ = await setup_project(client)
    assert (
        await client.get(f"/api/v1/projects/{project['id']}/timeline")
    ).status_code == 200
    spec = {
        "version": 1,
        "canvas": {"width": 320, "height": 180, "fps": 24},
        "tracks": [
            {
                "id": "video-main",
                "type": "video",
                "clips": [
                    {
                        "id": "title-card",
                        "start": 0,
                        "duration": 1,
                        "source": {"type": "text", "text": "Gate"},
                    }
                ],
            }
        ],
    }
    await client.put(
        f"/api/v1/projects/{project['id']}/timeline",
        json={"spec": spec},
    )
    await client.post(f"/api/v1/projects/{project['id']}/timeline/render")
    comment = await client.post(
        f"/api/v1/projects/{project['id']}/timeline/comments",
        json={"body": "Hold publication", "clip_id": "title-card"},
    )
    assert comment.status_code == 201
    check = await client.get(f"/api/v1/projects/{project['id']}/timeline/publish-check")
    assert check.status_code == 200
    assert check.json()["ready"] is False
    assert check.json()["unresolved_comments"] == 1


@pytest.mark.api
async def test_timeline_publish_can_target_youtube(client, monkeypatch):
    async def fake_publish(**kwargs):
        assert kwargs["privacy"] == "private"
        return "https://youtu.be/test-video"

    monkeypatch.setattr(
        "videoagent.api.timelines.publish_to_youtube",
        fake_publish,
    )
    project, _ = await setup_project(client)
    assert (
        await client.get(f"/api/v1/projects/{project['id']}/timeline")
    ).status_code == 200
    spec = {
        "version": 1,
        "canvas": {"width": 320, "height": 180, "fps": 24},
        "tracks": [
            {
                "id": "video-main",
                "type": "video",
                "clips": [
                    {
                        "id": "title-card",
                        "start": 0,
                        "duration": 1,
                        "source": {"type": "text", "text": "Publish"},
                    }
                ],
            }
        ],
    }
    await client.put(
        f"/api/v1/projects/{project['id']}/timeline",
        json={"spec": spec},
    )
    await client.post(f"/api/v1/projects/{project['id']}/timeline/render")
    await client.put(
        f"/api/v1/projects/{project['id']}/timeline/review-state",
        json={"status": "approved", "note": ""},
    )
    published = await client.post(
        f"/api/v1/projects/{project['id']}/timeline/publish",
        json={"confirm": True, "destination": "youtube", "privacy": "private"},
    )
    assert published.status_code == 200, published.text
    assert published.json()["status"] == "published"
    assert published.json()["url"] == "https://youtu.be/test-video"
