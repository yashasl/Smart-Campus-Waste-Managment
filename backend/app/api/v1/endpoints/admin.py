from __future__ import annotations

from fastapi import APIRouter, Depends, Query, status
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.exceptions import AppError
from app.core.permissions import require_roles, verify_csrf
from app.core.security import hash_password
from app.db.session import get_db
from app.models.building import Building, CampusArea, Floor
from app.models.category import CategoryDepartmentRule, ComplaintCategory
from app.models.complaint import Complaint
from app.models.department import Department
from app.models.enums import ComplaintStatus, Role
from app.models.user import User
from app.schemas.management import (
    AreaCreate,
    AreaOut,
    AreaUpdate,
    BuildingCreate,
    BuildingOut,
    BuildingUpdate,
    CategoryCreate,
    CategoryOut,
    CategoryUpdate,
    DepartmentCreate,
    DepartmentOut,
    DepartmentUpdate,
    FacilityManagerCreate,
    FacilityManagerOut,
    FacilityManagerUpdate,
    FloorCreate,
    FloorOut,
    FloorUpdate,
    LocationTreeOut,
    RuleCreate,
    RuleOut,
    RuleUpdate,
    UserUpdate,
)
from app.services.auth_service import create_facility_manager_account
from app.schemas.auth import UserOut

router = APIRouter(
    prefix="/admin",
    tags=["Administration"],
    dependencies=[Depends(require_roles(Role.super_admin)), Depends(verify_csrf)],
)


def commit_or_conflict(db: Session, message: str) -> None:
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise AppError(409, message, "conflict") from None


def department_to_out(item: Department, open_count: int = 0, total: int = 0) -> DepartmentOut:
    return DepartmentOut(
        id=item.id,
        name=item.name,
        code=item.code,
        description=item.description,
        is_active=item.is_active,
        created_at=item.created_at,
        updated_at=item.updated_at,
        open_complaints=open_count,
        total_complaints=total,
    )


def category_to_out(item: ComplaintCategory, complaint_count: int = 0) -> CategoryOut:
    return CategoryOut(
        id=item.id,
        name=item.name,
        description=item.description,
        default_department_id=item.default_department_id,
        default_department_name=item.default_department.name if item.default_department else None,
        default_priority=item.default_priority,
        is_active=item.is_active,
        complaint_count=complaint_count,
    )


def rule_to_out(item: CategoryDepartmentRule) -> RuleOut:
    return RuleOut(
        id=item.id,
        category_id=item.category_id,
        category_name=item.category.name if item.category else None,
        department_id=item.department_id,
        department_name=item.department.name if item.department else None,
        priority=item.priority,
        is_active=item.is_active,
    )


def facility_manager_to_out(user: User) -> FacilityManagerOut:
    return FacilityManagerOut(
        id=user.id,
        full_name=user.full_name,
        email=user.email,
        role=user.role,
        department_id=user.department_id,
        department_name=user.department.name if user.department else None,
        is_active=user.is_active,
        created_at=user.created_at,
    )


# ---------------------------------------------------------------------------
# Departments
# ---------------------------------------------------------------------------


@router.get("/departments", response_model=list[DepartmentOut])
def list_departments(db: Session = Depends(get_db)) -> list[DepartmentOut]:
    rows = db.execute(
        select(
            Complaint.department_id,
            func.count(Complaint.id).filter(Complaint.status != ComplaintStatus.resolved),
            func.count(Complaint.id),
        )
        .where(Complaint.department_id.is_not(None))
        .group_by(Complaint.department_id)
    ).all()
    counts = {row[0]: (int(row[1] or 0), int(row[2] or 0)) for row in rows}
    items = db.execute(select(Department).order_by(Department.name)).scalars().all()
    return [department_to_out(item, *counts.get(item.id, (0, 0))) for item in items]


@router.post("/departments", response_model=DepartmentOut, status_code=status.HTTP_201_CREATED)
def create_department(payload: DepartmentCreate, db: Session = Depends(get_db)) -> DepartmentOut:
    item = Department(
        name=payload.name,
        code=payload.code.upper(),
        description=payload.description,
        is_active=payload.is_active,
    )
    db.add(item)
    commit_or_conflict(db, "A department with that name or code already exists.")
    db.refresh(item)
    return department_to_out(item)


@router.patch("/departments/{department_id}", response_model=DepartmentOut)
def update_department(
    department_id: int, payload: DepartmentUpdate, db: Session = Depends(get_db)
) -> DepartmentOut:
    item = db.get(Department, department_id)
    if item is None:
        raise AppError(404, "Department not found.", "not_found")
    data = payload.model_dump(exclude_unset=True)
    if "name" in data and data["name"] is not None:
        item.name = data["name"]
    if "code" in data and data["code"] is not None:
        item.code = data["code"].upper()
    if "description" in data:
        item.description = data["description"]
    if "is_active" in data and data["is_active"] is not None:
        item.is_active = data["is_active"]
    commit_or_conflict(db, "A department with that name or code already exists.")
    db.refresh(item)
    return department_to_out(item)


@router.delete("/departments/{department_id}")
def delete_department(department_id: int, db: Session = Depends(get_db)) -> dict:
    item = db.get(Department, department_id)
    if item is None:
        raise AppError(404, "Department not found.", "not_found")
    references = {
        "users": db.execute(
            select(func.count(User.id)).where(User.department_id == department_id)
        ).scalar_one(),
        "complaints": db.execute(
            select(func.count(Complaint.id)).where(Complaint.department_id == department_id)
        ).scalar_one(),
        "categories": db.execute(
            select(func.count(ComplaintCategory.id)).where(
                ComplaintCategory.default_department_id == department_id
            )
        ).scalar_one(),
        "routing rules": db.execute(
            select(func.count(CategoryDepartmentRule.id)).where(
                CategoryDepartmentRule.department_id == department_id
            )
        ).scalar_one(),
        "campus areas": db.execute(
            select(func.count(CampusArea.id)).where(CampusArea.department_id == department_id)
        ).scalar_one(),
    }
    blocking = {name: count for name, count in references.items() if count}
    if blocking:
        detail = ", ".join(f"{count} {name}" for name, count in blocking.items())
        raise AppError(
            409,
            f"This department is still referenced by {detail}. Reassign those records first.",
            "department_in_use",
        )
    db.delete(item)
    db.commit()
    return {"message": "Department deleted."}


# ---------------------------------------------------------------------------
# Buildings
# ---------------------------------------------------------------------------


@router.get("/buildings", response_model=list[BuildingOut])
def admin_list_buildings(db: Session = Depends(get_db)) -> list[Building]:
    return list(db.execute(select(Building).order_by(Building.name)).scalars())


@router.post("/buildings", response_model=BuildingOut, status_code=status.HTTP_201_CREATED)
def create_building(payload: BuildingCreate, db: Session = Depends(get_db)) -> Building:
    item = Building(
        name=payload.name,
        code=payload.code.upper(),
        is_custom=payload.is_custom,
        is_active=payload.is_active,
    )
    db.add(item)
    commit_or_conflict(db, "A building with that name or code already exists.")
    db.refresh(item)
    return item


@router.patch("/buildings/{building_id}", response_model=BuildingOut)
def update_building(
    building_id: int, payload: BuildingUpdate, db: Session = Depends(get_db)
) -> Building:
    item = db.get(Building, building_id)
    if item is None:
        raise AppError(404, "Building not found.", "not_found")
    data = payload.model_dump(exclude_unset=True)
    if "name" in data and data["name"] is not None:
        item.name = data["name"]
    if "code" in data and data["code"] is not None:
        item.code = data["code"].upper()
    if "is_custom" in data and data["is_custom"] is not None:
        item.is_custom = data["is_custom"]
    if "is_active" in data and data["is_active"] is not None:
        item.is_active = data["is_active"]
    commit_or_conflict(db, "A building with that name or code already exists.")
    db.refresh(item)
    return item


@router.delete("/buildings/{building_id}")
def delete_building(building_id: int, db: Session = Depends(get_db)) -> dict:
    item = db.get(Building, building_id)
    if item is None:
        raise AppError(404, "Building not found.", "not_found")
    count = db.execute(
        select(func.count(Complaint.id)).where(Complaint.building_id == building_id)
    ).scalar_one()
    if count:
        raise AppError(
            409,
            f"This building is used by {count} complaint(s). Deactivate it instead of deleting.",
            "building_in_use",
        )
    db.delete(item)
    db.commit()
    return {"message": "Building deleted."}


# ---------------------------------------------------------------------------
# Areas
# ---------------------------------------------------------------------------


@router.get("/areas", response_model=list[AreaOut])
def admin_list_areas(
    building_id: int | None = None, db: Session = Depends(get_db)
) -> list[CampusArea]:
    stmt = select(CampusArea).order_by(CampusArea.name)
    if building_id is not None:
        stmt = stmt.where(CampusArea.building_id == building_id)
    return list(db.execute(stmt).scalars())


@router.post("/areas", response_model=AreaOut, status_code=status.HTTP_201_CREATED)
def create_area(payload: AreaCreate, db: Session = Depends(get_db)) -> CampusArea:
    if db.get(Building, payload.building_id) is None:
        raise AppError(422, "The selected building does not exist.", "invalid_building")
    if payload.department_id is not None and db.get(Department, payload.department_id) is None:
        raise AppError(422, "The selected department does not exist.", "invalid_department")
    item = CampusArea(
        building_id=payload.building_id,
        department_id=payload.department_id,
        name=payload.name,
        code=payload.code.upper(),
        is_active=payload.is_active,
    )
    db.add(item)
    commit_or_conflict(db, "An area with that code already exists in this building.")
    db.refresh(item)
    return item


@router.patch("/areas/{area_id}", response_model=AreaOut)
def update_area(area_id: int, payload: AreaUpdate, db: Session = Depends(get_db)) -> CampusArea:
    item = db.get(CampusArea, area_id)
    if item is None:
        raise AppError(404, "Area not found.", "not_found")
    data = payload.model_dump(exclude_unset=True)
    if "department_id" in data:
        if data["department_id"] is not None and db.get(Department, data["department_id"]) is None:
            raise AppError(422, "The selected department does not exist.", "invalid_department")
        item.department_id = data["department_id"]
    if "name" in data and data["name"] is not None:
        item.name = data["name"]
    if "code" in data and data["code"] is not None:
        item.code = data["code"].upper()
    if "is_active" in data and data["is_active"] is not None:
        item.is_active = data["is_active"]
    commit_or_conflict(db, "An area with that code already exists in this building.")
    db.refresh(item)
    return item


@router.delete("/areas/{area_id}")
def delete_area(area_id: int, db: Session = Depends(get_db)) -> dict:
    item = db.get(CampusArea, area_id)
    if item is None:
        raise AppError(404, "Area not found.", "not_found")
    count = db.execute(
        select(func.count(Complaint.id)).where(Complaint.campus_area_id == area_id)
    ).scalar_one()
    if count:
        raise AppError(
            409,
            f"This area is used by {count} complaint(s). Deactivate it instead.",
            "area_in_use",
        )
    db.delete(item)
    db.commit()
    return {"message": "Area deleted."}


# ---------------------------------------------------------------------------
# Floors
# ---------------------------------------------------------------------------


@router.get("/floors", response_model=list[FloorOut])
def admin_list_floors(
    building_id: int | None = None, db: Session = Depends(get_db)
) -> list[Floor]:
    stmt = select(Floor).order_by(Floor.building_id, Floor.sort_order, Floor.name)
    if building_id is not None:
        stmt = stmt.where(Floor.building_id == building_id)
    return list(db.execute(stmt).scalars())


@router.post("/floors", response_model=FloorOut, status_code=status.HTTP_201_CREATED)
def create_floor(payload: FloorCreate, db: Session = Depends(get_db)) -> Floor:
    if db.get(Building, payload.building_id) is None:
        raise AppError(422, "The selected building does not exist.", "invalid_building")
    item = Floor(
        building_id=payload.building_id,
        name=payload.name,
        sort_order=payload.sort_order,
        is_active=payload.is_active,
    )
    db.add(item)
    commit_or_conflict(db, "A floor with that name already exists in this building.")
    db.refresh(item)
    return item


@router.patch("/floors/{floor_id}", response_model=FloorOut)
def update_floor(floor_id: int, payload: FloorUpdate, db: Session = Depends(get_db)) -> Floor:
    item = db.get(Floor, floor_id)
    if item is None:
        raise AppError(404, "Floor not found.", "not_found")
    data = payload.model_dump(exclude_unset=True)
    if "name" in data and data["name"] is not None:
        item.name = data["name"]
    if "sort_order" in data and data["sort_order"] is not None:
        item.sort_order = data["sort_order"]
    if "is_active" in data and data["is_active"] is not None:
        item.is_active = data["is_active"]
    commit_or_conflict(db, "A floor with that name already exists in this building.")
    db.refresh(item)
    return item


@router.delete("/floors/{floor_id}")
def delete_floor(floor_id: int, db: Session = Depends(get_db)) -> dict:
    item = db.get(Floor, floor_id)
    if item is None:
        raise AppError(404, "Floor not found.", "not_found")
    count = db.execute(
        select(func.count(Complaint.id)).where(Complaint.floor_id == floor_id)
    ).scalar_one()
    if count:
        raise AppError(
            409,
            f"This floor is used by {count} complaint(s). Deactivate it instead.",
            "floor_in_use",
        )
    db.delete(item)
    db.commit()
    return {"message": "Floor deleted."}


# ---------------------------------------------------------------------------
# Categories & routing rules
# ---------------------------------------------------------------------------


@router.get("/categories", response_model=list[CategoryOut])
def admin_list_categories(db: Session = Depends(get_db)) -> list[CategoryOut]:
    counts = dict(
        db.execute(
            select(Complaint.category_id, func.count(Complaint.id)).group_by(Complaint.category_id)
        ).all()
    )
    items = db.execute(select(ComplaintCategory).order_by(ComplaintCategory.name)).scalars().all()
    return [category_to_out(item, int(counts.get(item.id, 0))) for item in items]


@router.post("/categories", response_model=CategoryOut, status_code=status.HTTP_201_CREATED)
def create_category(payload: CategoryCreate, db: Session = Depends(get_db)) -> CategoryOut:
    if payload.default_department_id is not None and db.get(
        Department, payload.default_department_id
    ) is None:
        raise AppError(422, "The selected default department does not exist.", "invalid_department")
    item = ComplaintCategory(
        name=payload.name,
        description=payload.description,
        default_department_id=payload.default_department_id,
        default_priority=payload.default_priority,
        is_active=payload.is_active,
    )
    db.add(item)
    commit_or_conflict(db, "A category with that name already exists.")
    db.refresh(item)
    return category_to_out(item)


@router.patch("/categories/{category_id}", response_model=CategoryOut)
def update_category(
    category_id: int, payload: CategoryUpdate, db: Session = Depends(get_db)
) -> CategoryOut:
    item = db.get(ComplaintCategory, category_id)
    if item is None:
        raise AppError(404, "Category not found.", "not_found")
    data = payload.model_dump(exclude_unset=True)
    if "default_department_id" in data:
        dept_id = data["default_department_id"]
        if dept_id is not None and db.get(Department, dept_id) is None:
            raise AppError(422, "The selected default department does not exist.", "invalid_department")
        item.default_department_id = dept_id
    if "name" in data and data["name"] is not None:
        item.name = data["name"]
    if "description" in data:
        item.description = data["description"]
    if "default_priority" in data:
        item.default_priority = data["default_priority"]
    if "is_active" in data and data["is_active"] is not None:
        item.is_active = data["is_active"]
    commit_or_conflict(db, "A category with that name already exists.")
    db.refresh(item)
    return category_to_out(item)


@router.delete("/categories/{category_id}")
def delete_category(category_id: int, db: Session = Depends(get_db)) -> dict:
    item = db.get(ComplaintCategory, category_id)
    if item is None:
        raise AppError(404, "Category not found.", "not_found")
    count = db.execute(
        select(func.count(Complaint.id)).where(Complaint.category_id == category_id)
    ).scalar_one()
    if count:
        raise AppError(
            409,
            f"This category is used by {count} complaint(s). Deactivate it instead.",
            "category_in_use",
        )
    db.delete(item)
    db.commit()
    return {"message": "Category deleted."}


@router.get("/routing-rules", response_model=list[RuleOut])
def list_rules(db: Session = Depends(get_db)) -> list[RuleOut]:
    items = (
        db.execute(
            select(CategoryDepartmentRule).order_by(
                CategoryDepartmentRule.category_id, CategoryDepartmentRule.priority
            )
        )
        .scalars()
        .all()
    )
    return [rule_to_out(item) for item in items]


@router.post("/routing-rules", response_model=RuleOut, status_code=status.HTTP_201_CREATED)
def create_rule(payload: RuleCreate, db: Session = Depends(get_db)) -> RuleOut:
    if db.get(ComplaintCategory, payload.category_id) is None:
        raise AppError(422, "The selected category does not exist.", "invalid_category")
    if db.get(Department, payload.department_id) is None:
        raise AppError(422, "The selected department does not exist.", "invalid_department")
    item = CategoryDepartmentRule(
        category_id=payload.category_id,
        department_id=payload.department_id,
        priority=payload.priority,
        is_active=payload.is_active,
    )
    db.add(item)
    commit_or_conflict(db, "A routing rule for this category and department already exists.")
    db.refresh(item)
    return rule_to_out(item)


@router.patch("/routing-rules/{rule_id}", response_model=RuleOut)
def update_rule(rule_id: int, payload: RuleUpdate, db: Session = Depends(get_db)) -> RuleOut:
    item = db.get(CategoryDepartmentRule, rule_id)
    if item is None:
        raise AppError(404, "Routing rule not found.", "not_found")
    data = payload.model_dump(exclude_unset=True)
    if "priority" in data and data["priority"] is not None:
        item.priority = data["priority"]
    if "is_active" in data and data["is_active"] is not None:
        item.is_active = data["is_active"]
    db.commit()
    db.refresh(item)
    return rule_to_out(item)


@router.delete("/routing-rules/{rule_id}")
def delete_rule(rule_id: int, db: Session = Depends(get_db)) -> dict:
    item = db.get(CategoryDepartmentRule, rule_id)
    if item is None:
        raise AppError(404, "Routing rule not found.", "not_found")
    db.delete(item)
    db.commit()
    return {"message": "Routing rule deleted."}


# ---------------------------------------------------------------------------
# User accounts
# ---------------------------------------------------------------------------


def regular_user_to_out(user: User) -> UserOut:
    return UserOut(
        id=user.id,
        full_name=user.full_name,
        email=user.email,
        role=user.role,
        department_id=user.department_id if user.role != Role.user else None,
        department_name=user.department.name if user.department else None,
        is_active=user.is_active,
        created_at=user.created_at,
    )


@router.get("/users", response_model=list[UserOut])
def list_users(
    active: bool | None = None,
    search: str | None = Query(default=None, max_length=120),
    db: Session = Depends(get_db),
) -> list[UserOut]:
    stmt = select(User).where(User.role == Role.user)
    if active is not None:
        stmt = stmt.where(User.is_active.is_(active))
    if search:
        pattern = f"%{search.strip()}%"
        stmt = stmt.where(User.full_name.ilike(pattern) | User.email.ilike(pattern))
    users = db.execute(stmt.order_by(User.created_at.desc())).scalars().all()
    return [regular_user_to_out(user) for user in users]


@router.patch("/users/{user_id}", response_model=UserOut)
def update_user(
    user_id: int,
    payload: UserUpdate,
    db: Session = Depends(get_db),
) -> UserOut:
    user = db.get(User, user_id)
    if user is None or user.role != Role.user:
        raise AppError(404, "User not found.", "not_found")
    data = payload.model_dump(exclude_unset=True)
    if "full_name" in data and data["full_name"] is not None:
        user.full_name = " ".join(data["full_name"].split())
    if "is_active" in data and data["is_active"] is not None:
        user.is_active = data["is_active"]
    commit_or_conflict(db, "That update conflicts with an existing account.")
    db.refresh(user)
    return regular_user_to_out(user)


@router.delete("/users/{user_id}")
def delete_user(user_id: int, db: Session = Depends(get_db)) -> dict:
    user = db.get(User, user_id)
    if user is None or user.role != Role.user:
        raise AppError(404, "User not found.", "not_found")
    complaint_count = db.execute(
        select(func.count(Complaint.id)).where(Complaint.reporter_id == user_id)
    ).scalar_one()
    if complaint_count:
        raise AppError(
            409,
            f"This user has {complaint_count} complaint(s). Deactivate the account instead of deleting.",
            "user_in_use",
        )
    db.delete(user)
    db.commit()
    return {"message": "User deleted."}


# ---------------------------------------------------------------------------
# Facility Manager accounts
# ---------------------------------------------------------------------------


@router.get("/facility-managers", response_model=list[FacilityManagerOut])
def list_facility_managers(
    department_id: int | None = None,
    active: bool | None = None,
    search: str | None = Query(default=None, max_length=120),
    db: Session = Depends(get_db),
) -> list[FacilityManagerOut]:
    stmt = select(User).where(User.role == Role.facility_manager)
    if department_id is not None:
        stmt = stmt.where(User.department_id == department_id)
    if active is not None:
        stmt = stmt.where(User.is_active.is_(active))
    if search:
        pattern = f"%{search.strip()}%"
        stmt = stmt.where(
            User.full_name.ilike(pattern) | User.email.ilike(pattern)
        )
    users = db.execute(stmt.order_by(User.full_name)).scalars().all()
    return [facility_manager_to_out(user) for user in users]


@router.post("/facility-managers", response_model=FacilityManagerOut, status_code=status.HTTP_201_CREATED)
def create_facility_manager(payload: FacilityManagerCreate, db: Session = Depends(get_db)) -> FacilityManagerOut:
    department = db.get(Department, payload.department_id)
    if department is None or not department.is_active:
        raise AppError(
            422, "Please choose an active department for this facility manager.", "invalid_department"
        )
    user = create_facility_manager_account(db, payload, department_exists=True)
    return facility_manager_to_out(user)


@router.patch("/facility-managers/{fm_id}", response_model=FacilityManagerOut)
def update_facility_manager(
    fm_id: int, payload: FacilityManagerUpdate, db: Session = Depends(get_db)
) -> FacilityManagerOut:
    user = db.get(User, fm_id)
    if user is None or user.role != Role.facility_manager:
        raise AppError(404, "Facility Manager not found.", "not_found")
    data = payload.model_dump(exclude_unset=True)
    if "department_id" in data and data["department_id"] is not None:
        department = db.get(Department, data["department_id"])
        if department is None or not department.is_active:
            raise AppError(422, "The selected department is not active.", "invalid_department")
        user.department_id = department.id
    if "is_active" in data and data["is_active"] is not None:
        user.is_active = data["is_active"]
    if "full_name" in data and data["full_name"] is not None:
        user.full_name = " ".join(data["full_name"].split())
    if data.get("password"):
        user.password_hash = hash_password(data["password"])

    commit_or_conflict(db, "That update conflicts with an existing account.")
    db.refresh(user)
    return facility_manager_to_out(user)


# ---------------------------------------------------------------------------
# Combined location tree
# ---------------------------------------------------------------------------


@router.get("/locations", response_model=LocationTreeOut)
def location_tree(db: Session = Depends(get_db)) -> LocationTreeOut:
    buildings = db.execute(select(Building).order_by(Building.name)).scalars().all()
    areas = db.execute(select(CampusArea).order_by(CampusArea.name)).scalars().all()
    floors = db.execute(
        select(Floor).order_by(Floor.building_id, Floor.sort_order, Floor.name)
    ).scalars().all()
    return LocationTreeOut(
        buildings=[BuildingOut.model_validate(item) for item in buildings],
        areas=[AreaOut.model_validate(item) for item in areas],
        floors=[FloorOut.model_validate(item) for item in floors],
    )
