from __future__ import annotations

import json
from datetime import date
from pathlib import Path
from typing import Literal

from fastapi import APIRouter, Depends, File, Form, Query, UploadFile, status
from fastapi.responses import FileResponse
from pydantic import ValidationError
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.exceptions import AppError
from app.core.permissions import (
    can_view_assigned_to,
    can_view_complaint,
    get_current_user,
    require_roles,
    verify_csrf,
)
from app.db.session import get_db
from app.models.complaint import Complaint, ComplaintAttachment
from app.models.enums import ComplaintStatus, Priority, Role
from app.models.user import User
from app.schemas.common import PaginationOut
from app.schemas.complaint import (
    ComplaintCreate,
    ComplaintHistoryOut,
    ComplaintOut,
    ManagerAssignmentIn,
    StatusUpdateIn,
    WorkAssignmentIn,
)
from app.services.assignment_service import assign_manager
from app.services.assignment_service import record_work_assignment as assign_work
from app.services.assignment_service import transition_status
from app.services.complaint_service import (
    apply_complaint_filters,
    create_complaint,
    load_complaint,
    paginate_complaints,
    serialize_complaint,
    serialize_history,
)
from app.services.upload_service import attachment_path
from app.api.v1.endpoints.utils import page_meta, parse_date_range

router = APIRouter(prefix="/complaints", tags=["Complaints"])

SortField = Literal["created_at", "updated_at", "priority", "status", "reference"]


@router.post("", response_model=ComplaintOut, status_code=status.HTTP_201_CREATED)
async def submit_complaint(
    payload: str = Form(..., description="JSON encoded complaint fields"),
    files: list[UploadFile] | None = File(default=None),
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
    _: None = Depends(verify_csrf),
) -> ComplaintOut:
    try:
        parsed = ComplaintCreate.model_validate_json(payload)
    except ValidationError as exc:
        details = [
            {
                "field": ".".join(str(part) for part in err.get("loc", []) if part != "body"),
                "message": err.get("msg", "Invalid value"),
                "type": err.get("type", "value_error"),
            }
            for err in exc.errors()
        ]
        raise AppError(
            422,
            "Some complaint details are invalid. Please review the form.",
            "validation_error",
            details,
        ) from None
    except json.JSONDecodeError:
        raise AppError(422, "The complaint payload is not valid JSON.", "invalid_payload") from None

    complaint = await create_complaint(db, user, parsed, files or [])
    return serialize_complaint(complaint, user, include_attachments=True)


@router.get("/mine", response_model=PaginationOut[ComplaintOut])
def my_complaints(
    page: int = Query(1, ge=1),
    page_size: int = Query(10, ge=1, le=100),
    status_filter: ComplaintStatus | None = Query(default=None, alias="status"),
    search: str | None = Query(default=None, max_length=200),
    date_from: date | None = None,
    date_to: date | None = None,
    sort_by: SortField = "created_at",
    sort_dir: Literal["asc", "desc"] = "desc",
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> PaginationOut[ComplaintOut]:
    start, end = parse_date_range(date_from, date_to)
    stmt = select(Complaint).where(Complaint.reporter_id == user.id)
    stmt = apply_complaint_filters(
        stmt,
        status=status_filter,
        search=search,
        date_from=start,
        date_to=end,
    )
    rows, total = paginate_complaints(db, stmt, page, page_size, sort_by, sort_dir)
    return PaginationOut[ComplaintOut](
        items=[serialize_complaint(item, user, include_attachments=False) for item in rows],
        **page_meta(total, page, page_size),
    )


@router.get("", response_model=PaginationOut[ComplaintOut])
def list_complaints(
    page: int = Query(1, ge=1),
    page_size: int = Query(10, ge=1, le=100),
    status_filter: ComplaintStatus | None = Query(default=None, alias="status"),
    category_id: int | None = None,
    priority: Priority | None = None,
    building_id: int | None = None,
    department_id: int | None = None,
    date_from: date | None = None,
    date_to: date | None = None,
    search: str | None = Query(default=None, max_length=200),
    sort_by: SortField = "created_at",
    sort_dir: Literal["asc", "desc"] = "desc",
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> PaginationOut[ComplaintOut]:
    if user.role == Role.user:
        # Users only see their own complaints via /mine
        raise AppError(403, "Use your personal complaint list.", "forbidden")

    start, end = parse_date_range(date_from, date_to)
    stmt = select(Complaint)

    # Facility Managers see complaints in their assigned department
    if user.role == Role.facility_manager:
        if department_id is not None and department_id != user.department_id:
            raise AppError(403, "You can only view complaints in your assigned department.", "forbidden")
        stmt = stmt.where(Complaint.department_id == user.department_id)
    elif department_id is not None:
        stmt = stmt.where(Complaint.department_id == department_id)

    stmt = apply_complaint_filters(
        stmt,
        status=status_filter,
        category_id=category_id,
        priority=priority,
        building_id=building_id,
        department_id=department_id,
        date_from=start,
        date_to=end,
        search=search,
    )
    rows, total = paginate_complaints(db, stmt, page, page_size, sort_by, sort_dir)
    return PaginationOut[ComplaintOut](
        items=[serialize_complaint(item, user, include_attachments=False) for item in rows],
        **page_meta(total, page, page_size),
    )


@router.get("/{complaint_id}", response_model=ComplaintOut)
def get_complaint(
    complaint_id: int,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> ComplaintOut:
    complaint = load_complaint(db, complaint_id)
    if complaint is None or not can_view_complaint(user, complaint):
        raise AppError(404, "Complaint not found.", "not_found")
    return serialize_complaint(complaint, user, include_attachments=True)


@router.get("/{complaint_id}/history", response_model=list[ComplaintHistoryOut])
def get_complaint_history(
    complaint_id: int,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> list[ComplaintHistoryOut]:
    complaint = load_complaint(db, complaint_id)
    if complaint is None or not can_view_complaint(user, complaint):
        raise AppError(404, "Complaint not found.", "not_found")
    return [serialize_history(entry, user) for entry in complaint.history]


@router.patch("/{complaint_id}/assign-manager", response_model=ComplaintOut)
def assign_facility_manager(
    complaint_id: int,
    payload: ManagerAssignmentIn,
    db: Session = Depends(get_db),
    admin: User = Depends(require_roles(Role.super_admin)),
    _: None = Depends(verify_csrf),
) -> ComplaintOut:
    complaint = load_complaint(db, complaint_id)
    if complaint is None:
        raise AppError(404, "Complaint not found.", "not_found")
    updated = assign_manager(
        db,
        complaint,
        admin,
        payload.facility_manager_id,
        payload.note,
        payload.expected_version,
    )
    return serialize_complaint(updated, admin, include_attachments=True)


@router.patch("/{complaint_id}/work-assignment", response_model=ComplaintOut)
def record_work_assignment(
    complaint_id: int,
    payload: WorkAssignmentIn,
    db: Session = Depends(get_db),
    fm: User = Depends(require_roles(Role.facility_manager)),
    _: None = Depends(verify_csrf),
) -> ComplaintOut:
    complaint = load_complaint(db, complaint_id)
    if complaint is None:
        raise AppError(404, "Complaint not found.", "not_found")
    if complaint.department_id != fm.department_id:
        raise AppError(403, "You can only assign work in your assigned department.", "forbidden")
    updated = assign_work(
        db,
        complaint,
        fm,
        payload.assigned_to,
        payload.work_assignment_notes,
        payload.expected_version,
    )
    return serialize_complaint(updated, fm, include_attachments=True)


@router.patch("/{complaint_id}/status", response_model=ComplaintOut)
def update_status(
    complaint_id: int,
    payload: StatusUpdateIn,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
    _: None = Depends(verify_csrf),
) -> ComplaintOut:
    complaint = load_complaint(db, complaint_id)
    if complaint is None:
        raise AppError(404, "Complaint not found.", "not_found")
    if not can_view_complaint(user, complaint):
        raise AppError(404, "Complaint not found.", "not_found")

    # Only Facility Managers and Super Admins can change status
    if user.role not in (Role.facility_manager, Role.super_admin):
        raise AppError(403, "Only Facility Managers and Super Admins can update complaint status.", "forbidden")

    # Facility Managers can only update complaints in their department
    if user.role == Role.facility_manager and complaint.department_id != user.department_id:
        raise AppError(403, "You can only update complaints in your assigned department.", "forbidden")

    updated = transition_status(
        db,
        complaint,
        user,
        payload.status,
        payload.note,
        payload.resolution_note,
        payload.expected_version,
    )
    return serialize_complaint(updated, user, include_attachments=True)


@router.get("/{complaint_id}/attachments/{attachment_id}")
def download_attachment(
    complaint_id: int,
    attachment_id: int,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
) -> FileResponse:
    complaint = db.get(Complaint, complaint_id)
    if complaint is None or not can_view_complaint(user, complaint):
        raise AppError(404, "Attachment not found.", "not_found")
    attachment = db.execute(
        select(ComplaintAttachment).where(
            ComplaintAttachment.id == attachment_id,
            ComplaintAttachment.complaint_id == complaint_id,
        )
    ).scalar_one_or_none()
    if attachment is None:
        raise AppError(404, "Attachment not found.", "not_found")
    path: Path = attachment_path(attachment.storage_key)
    if not path.is_file():
        raise AppError(404, "Attachment file is missing.", "not_found")
    return FileResponse(
        path,
        media_type=attachment.content_type,
        filename=attachment.original_filename,
        content_disposition_type="inline",
        headers={
            "Cache-Control": "private, max-age=300",
            "Content-Security-Policy": "default-src 'none'; sandbox",
        },
    )
