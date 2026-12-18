from __future__ import annotations

from fastapi import APIRouter, Depends
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.exceptions import AppError
from app.core.permissions import get_current_user
from app.db.session import get_db
from app.models.building import Building, CampusArea, Floor
from app.models.category import ComplaintCategory
from app.models.department import Department
from app.models.enums import Priority
from app.models.user import User
from app.schemas.management import AreaOut, BuildingOut, CategoryOut, DepartmentOut, FloorOut

router = APIRouter(tags=["Configuration"])


@router.get("/buildings", response_model=list[BuildingOut])
def list_buildings(
    db: Session = Depends(get_db), user: User = Depends(get_current_user)
) -> list[Building]:
    return list(
        db.execute(
            select(Building).where(Building.is_active.is_(True)).order_by(Building.name)
        ).scalars()
    )


@router.get("/buildings/{building_id}/areas", response_model=list[AreaOut])
def list_building_areas(
    building_id: int,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> list[CampusArea]:
    building = db.get(Building, building_id)
    if building is None or not building.is_active:
        raise AppError(404, "Building not found.", "not_found")
    return list(
        db.execute(
            select(CampusArea)
            .where(CampusArea.building_id == building_id, CampusArea.is_active.is_(True))
            .order_by(CampusArea.name)
        ).scalars()
    )


@router.get("/buildings/{building_id}/floors", response_model=list[FloorOut])
def list_building_floors(
    building_id: int,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> list[Floor]:
    building = db.get(Building, building_id)
    if building is None or not building.is_active:
        raise AppError(404, "Building not found.", "not_found")
    return list(
        db.execute(
            select(Floor)
            .where(Floor.building_id == building_id, Floor.is_active.is_(True))
            .order_by(Floor.sort_order, Floor.name)
        ).scalars()
    )


@router.get("/categories", response_model=list[CategoryOut])
def list_categories(
    db: Session = Depends(get_db), user: User = Depends(get_current_user)
) -> list[CategoryOut]:
    categories = (
        db.execute(
            select(ComplaintCategory)
            .where(ComplaintCategory.is_active.is_(True))
            .order_by(ComplaintCategory.name)
        )
        .scalars()
        .all()
    )
    return [
        CategoryOut(
            id=item.id,
            name=item.name,
            description=item.description,
            default_department_id=item.default_department_id,
            default_department_name=item.default_department.name if item.default_department else None,
            default_priority=item.default_priority,
            is_active=item.is_active,
        )
        for item in categories
    ]


@router.get("/departments", response_model=list[DepartmentOut])
def list_departments(
    db: Session = Depends(get_db), user: User = Depends(get_current_user)
) -> list[Department]:
    return list(
        db.execute(
            select(Department).where(Department.is_active.is_(True)).order_by(Department.name)
        ).scalars()
    )


@router.get("/priorities", response_model=list[str])
def list_priorities(user: User = Depends(get_current_user)) -> list[str]:
    return [item.value for item in Priority]


@router.get("/config/upload-policy")
def upload_policy(user: User = Depends(get_current_user)) -> dict:
    from app.core.config import settings

    return {
        "max_attachments": settings.max_attachments,
        "max_upload_mb": settings.max_upload_mb,
        "allowed_types": ["image/jpeg", "image/png", "image/webp"],
        "allowed_extensions": [".jpg", ".jpeg", ".png", ".webp"],
    }
