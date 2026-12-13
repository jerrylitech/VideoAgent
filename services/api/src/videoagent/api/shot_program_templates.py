"""Shot Program template catalog."""

from fastapi import APIRouter

from videoagent.services.shot_program_templates import list_shot_program_templates

router = APIRouter(prefix="/shot-program-templates", tags=["shot-programs"])


@router.get("")
async def list_templates() -> list[dict[str, object]]:
    return [
        {
            "id": template.id,
            "title": template.title,
            "description": template.description,
            "program": template.program.model_dump(mode="json"),
        }
        for template in list_shot_program_templates()
    ]
