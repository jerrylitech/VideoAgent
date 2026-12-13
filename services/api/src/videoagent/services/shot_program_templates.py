"""Built-in VisualProgram templates."""

from __future__ import annotations

from dataclasses import dataclass

from videoagent.services.shot_program import VisualProgram


@dataclass(frozen=True)
class ShotProgramTemplate:
    id: str
    title: str
    description: str
    program: VisualProgram


_TEMPLATES = (
    ShotProgramTemplate(
        id="product-rotation",
        title="Product rotation",
        description="A product rotates in place against a static background.",
        program=VisualProgram(
            duration_seconds=5,
            entities=[
                {"id": "product", "name": "Product", "kind": "product"},
                {"id": "background", "name": "Background", "kind": "background"},
            ],
            actions=[
                {"target": "product", "kind": "rotate", "start": 0, "end": 5},
                {"target": "product", "kind": "scale", "start": 0, "end": 5},
            ],
            camera={"movement": "static", "start": 0, "end": 5},
            layers={"order": ["background", "product"]},
        ),
    ),
    ShotProgramTemplate(
        id="logo-intro",
        title="Logo intro",
        description="A logo scales in over a background, then holds.",
        program=VisualProgram(
            duration_seconds=3,
            entities=[
                {"id": "background", "name": "Background", "kind": "background"},
                {"id": "logo", "name": "Logo", "kind": "logo"},
            ],
            actions=[
                {"target": "logo", "kind": "scale", "start": 0, "end": 1.2},
                {"target": "logo", "kind": "fade", "start": 0, "end": 1.2},
            ],
            camera={"movement": "static", "start": 0, "end": 3},
            layers={"order": ["background", "logo"]},
        ),
    ),
    ShotProgramTemplate(
        id="text-card",
        title="Text card",
        description="A text title fades in and holds.",
        program=VisualProgram(
            duration_seconds=3,
            entities=[
                {"id": "title", "name": "Title", "kind": "text"},
            ],
            actions=[
                {"target": "title", "kind": "fade", "start": 0, "end": 0.8},
            ],
            camera={"movement": "static", "start": 0, "end": 3},
            layers={"order": ["title"]},
        ),
    ),
)


def list_shot_program_templates() -> list[ShotProgramTemplate]:
    return list(_TEMPLATES)


def get_shot_program_template(template_id: str) -> ShotProgramTemplate | None:
    return next((item for item in _TEMPLATES if item.id == template_id), None)
