from __future__ import annotations

from datetime import datetime, timezone

from sqlalchemy import Select, case, func, or_, select
from sqlalchemy.orm import Session, selectinload
from fastapi import UploadFile

from app.core.exceptions import AppError
from app.core.permissions import can_view_assigned_to
from app.models.building import Building, CampusArea, Floor
from app.models.category import ComplaintCategory
from app.models.complaint import Complaint, ComplaintHistory
from app.models.enums import (
    ComplaintStatus,
    HistoryEvent,
    Priority,
    Role,
)
from app.models.user import User
from app.schemas.complaint import (
    AreaRef,
    AttachmentOut,
    BuildingRef,
    CategoryRef,
    ComplaintCreate,
    ComplaintHistoryOut,
    ComplaintOut,
    DepartmentRef,
    FloorRef,
    ManagerRef,
)
from app.services.upload_service import delete_attachments, save_uploads
from app.utils.refs import next_complaint_reference

PRIORITY_SORT = case(
    (Complaint.priority == Priority.urgent, 4),
    (Complaint.priority == Priority.high, 3),
    (Complaint.priority == Priority.medium, 2),
    else_=1,
)
STATUS_SORT = case(
    (Complaint.status == ComplaintStatus.submitted, 1),
    (Complaint.status == ComplaintStatus.under_review, 2),
    (Complaint.status == ComplaintStatus.in_progress, 3),
    else_=4,
)
SORT_COLUMNS = {
    "created_at": Complaint.created_at,
    "updated_at": Complaint.updated_at,
    "reference": Complaint.reference,
    "priority": PRIORITY_SORT,
    "status": STATUS_SORT,
}


def _escape_like(value: str) -> str:
    return value.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")


def load_complaint(db: Session, complaint_id: int) -> Complaint | None:
    return db.execute(
        select(Complaint)
        .where(Complaint.id == complaint_id)
        .options(
            selectinload(Complaint.attachments),
            selectinload(Complaint.history),
        )
    ).scalar_one_or_none()


async def create_complaint(
    db: Session,
    user: User,
    payload: ComplaintCreate,
    files: list[UploadFile],
) -> Complaint:
    category = db.get(ComplaintCategory, payload.category_id)
    if category is None or not category.is_active:
        raise AppError(422, "Please choose an active waste category.", "invalid_category")

    building = db.get(Building, payload.building_id)
    if building is None or not building.is_active:
        raise AppError(422, "Please choose an active campus building.", "invalid_building")

    area: CampusArea | None = None
    if payload.campus_area_id is not None:
        area = db.get(CampusArea, payload.campus_area_id)
        if area is None or not area.is_active or area.building_id != building.id:
            raise AppError(
                422,
                "The selected area does not belong to the chosen building.",
                "invalid_area",
            )

    floor: Floor | None = None
    if payload.floor_id is not None:
        floor = db.get(Floor, payload.floor_id)
        if floor is None or not floor.is_active or floor.building_id != building.id:
            raise AppError(
                422,
                "The selected floor does not belong to the chosen building.",
                "invalid_floor",
            )

    custom_location = payload.custom_location
    if building.is_custom:
        if not custom_location:
            raise AppError(
                422,
                "Please describe the custom location.",
                "custom_location_required",
            )
    else:
        custom_location = None

    reference = next_complaint_reference(db)
    complaint = Complaint(
        reference=reference,
        reporter=user,
        reporter_id=user.id,
        title=payload.title,
        description=payload.description.strip(),
        category=category,
        category_id=category.id,
        priority=payload.priority,
        status=ComplaintStatus.submitted,
        building=building,
        building_id=building.id,
        campus_area=area,
        campus_area_id=area.id if area else None,
        floor=floor,
        floor_id=floor.id if floor else None,
        room_area=payload.room_area,
        custom_location=custom_location,
        nearby_landmark=payload.nearby_landmark,
    )
    db.add(complaint)
    attachments = []
    try:
        db.flush()
        db.add(
            ComplaintHistory(
                complaint=complaint,
                actor=user,
                actor_id=user.id,
                event_type=HistoryEvent.submitted.value,
                new_status=ComplaintStatus.submitted.value,
                note="Complaint submitted.",
                event_metadata={"priority": payload.priority.value, "category_id": category.id},
            )
        )
        attachments = await save_uploads(files, complaint, user.id, db)
        db.commit()
    except Exception:
        db.rollback()
        delete_attachments(attachments)
        raise

    db.refresh(complaint)
    return complaint


def apply_complaint_filters(
    stmt: Select,
    *,
    status: ComplaintStatus | None = None,
    category_id: int | None = None,
    priority: Priority | None = None,
    building_id: int | None = None,
    department_id: int | None = None,
    assigned_manager_id: int | None = None,
    unassigned: bool = False,
    date_from: datetime | None = None,
    date_to: datetime | None = None,
    search: str | None = None,
) -> Select:
    if status is not None:
        stmt = stmt.where(Complaint.status == status)
    if category_id is not None:
        stmt = stmt.where(Complaint.category_id == category_id)
    if priority is not None:
        stmt = stmt.where(Complaint.priority == priority)
    if building_id is not None:
        stmt = stmt.where(Complaint.building_id == building_id)
    if department_id is not None:
        stmt = stmt.where(Complaint.department_id == department_id)
    if assigned_manager_id is not None:
        stmt = stmt.where(Complaint.assigned_manager_id == assigned_manager_id)
    if unassigned:
        stmt = stmt.where(Complaint.assigned_manager_id.is_(None))
    if date_from is not None:
        stmt = stmt.where(Complaint.created_at >= date_from)
    if date_to is not None:
        stmt = stmt.where(Complaint.created_at < date_to)
    if search:
        pattern = f"%{_escape_like(search.strip())}%"
        stmt = stmt.where(
            or_(
                Complaint.reference.ilike(pattern, escape="\\"),
                Complaint.title.ilike(pattern, escape="\\"),
                Complaint.description.ilike(pattern, escape="\\"),
                Complaint.room_area.ilike(pattern, escape="\\"),
                Complaint.custom_location.ilike(pattern, escape="\\"),
                Complaint.nearby_landmark.ilike(pattern, escape="\\"),
            )
        )
    return stmt


def paginate_complaints(
    db: Session,
    stmt: Select,
    page: int,
    page_size: int,
    sort_by: str,
    sort_dir: str,
) -> tuple[list[Complaint], int]:
    count_stmt = stmt.order_by(None).with_only_columns(func.count(Complaint.id))
    total = int(db.execute(count_stmt).scalar_one() or 0)
    column = SORT_COLUMNS.get(sort_by, Complaint.created_at)
    ordering = column.desc() if sort_dir == "desc" else column.asc()
    rows = (
        db.execute(stmt.order_by(ordering, Complaint.id.desc()).offset((page - 1) * page_size).limit(page_size))
        .scalars()
        .unique()
        .all()
    )
    return list(rows), total


def serialize_attachment(complaint: Complaint, attachment) -> AttachmentOut:
    return AttachmentOut(
        id=attachment.id,
        original_filename=attachment.original_filename,
        content_type=attachment.content_type,
        size_bytes=attachment.size_bytes,
        url=f"/api/v1/complaints/{complaint.id}/attachments/{attachment.id}",
    )


def serialize_manager(complaint: Complaint) -> ManagerRef | None:
    manager = complaint.assigned_manager
    if manager is None:
        return None
    return ManagerRef(
        id=manager.id,
        full_name=manager.full_name,
        department_id=manager.department_id,
        department_name=manager.department.name if manager.department else None,
    )


def serialize_complaint(
    complaint: Complaint,
    viewer: User,
    *,
    include_attachments: bool = True,
) -> ComplaintOut:
    show_assigned = can_view_assigned_to(viewer, complaint)
    reporter_name = None
    reporter_email = None
    if viewer.role == Role.super_admin:
        reporter_name = complaint.reporter.full_name if complaint.reporter else None
        reporter_email = complaint.reporter.email if complaint.reporter else None
    elif complaint.reporter_id == viewer.id:
        reporter_name = complaint.reporter.full_name if complaint.reporter else None

    attachments = (
        [serialize_attachment(complaint, item) for item in complaint.attachments]
        if include_attachments
        else []
    )

    return ComplaintOut(
        id=complaint.id,
        reference=complaint.reference,
        title=complaint.title,
        description=complaint.description,
        category=CategoryRef(id=complaint.category.id, name=complaint.category.name),
        priority=complaint.priority,
        status=complaint.status,
        building=BuildingRef(
            id=complaint.building.id, name=complaint.building.name, code=complaint.building.code
        ),
        campus_area=(
            AreaRef(
                id=complaint.campus_area.id,
                name=complaint.campus_area.name,
                code=complaint.campus_area.code,
            )
            if complaint.campus_area
            else None
        ),
        floor=(
            FloorRef(id=complaint.floor.id, name=complaint.floor.name) if complaint.floor else None
        ),
        room_area=complaint.room_area,
        custom_location=complaint.custom_location,
        nearby_landmark=complaint.nearby_landmark,
        department=(
            DepartmentRef(
                id=complaint.department.id,
                name=complaint.department.name,
                code=complaint.department.code,
            )
            if complaint.department
            else None
        ),
        assigned_manager=serialize_manager(complaint) if show_assigned else None,
        assigned_to=complaint.assigned_to,
        work_assignment_notes=complaint.work_assignment_notes if show_assigned else None,
        reporter_id=complaint.reporter_id,
        reporter_name=reporter_name,
        reporter_email=reporter_email,
        resolution_note=complaint.resolution_note,
        resolved_at=complaint.resolved_at,
        created_at=complaint.created_at,
        updated_at=complaint.updated_at,
        version=complaint.version,
        attachments=attachments,
    )


def serialize_history(
    entry: ComplaintHistory,
    viewer: User,
) -> ComplaintHistoryOut:
    is_super_admin = viewer.role == Role.super_admin
    is_fm = viewer.role == Role.facility_manager

    actor_name: str | None = None
    actor_role: str | None = None
    if entry.actor is None:
        actor_name = "System"
    else:
        actor_role = entry.actor.role.value
        if is_super_admin:
            actor_name = entry.actor.full_name
        elif entry.actor_id == viewer.id:
            actor_name = "You"
        elif entry.actor.role == Role.super_admin:
            actor_name = "Super Admin"
        else:
            actor_name = "Facility Manager"

    metadata = entry.event_metadata
    if not (is_super_admin or is_fm) and metadata and "facility_manager_name" in metadata:
        metadata = {key: value for key, value in metadata.items() if key != "facility_manager_name"}

    return ComplaintHistoryOut(
        id=entry.id,
        event_type=entry.event_type,
        old_status=entry.old_status,
        new_status=entry.new_status,
        actor_name=actor_name,
        actor_role=actor_role,
        note=entry.note,
        event_metadata=metadata,
        created_at=entry.created_at,
    )


def ensure_complaint_version(complaint: Complaint, expected_version: int | None) -> None:
    if expected_version is not None and expected_version != complaint.version:
        raise AppError(
            409,
            "This complaint was updated by someone else. Refresh and try again.",
            "version_conflict",
        )


def add_history(
    db: Session,
    complaint: Complaint,
    *,
    actor: User | None,
    event_type: str,
    note: str | None = None,
    old_status: str | None = None,
    new_status: str | None = None,
    metadata: dict | None = None,
) -> None:
    db.add(
        ComplaintHistory(
            complaint=complaint,
            actor=actor,
            actor_id=actor.id if actor else None,
            event_type=event_type,
            old_status=old_status,
            new_status=new_status,
            note=note,
            event_metadata=metadata,
        )
    )


def touch(complaint: Complaint) -> None:
    complaint.version += 1
    complaint.updated_at = datetime.now(timezone.utc)
