from __future__ import annotations

from datetime import datetime, timezone

from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.exceptions import AppError
from app.models.complaint import Complaint
from app.models.department import Department
from app.models.enums import ComplaintStatus, HistoryEvent, Role
from app.models.user import User
from app.services.complaint_service import (
    add_history,
    ensure_complaint_version,
    touch,
)


def record_work_assignment(
    db: Session,
    complaint: Complaint,
    fm: User,
    assigned_to: str,
    work_assignment_notes: str | None,
    expected_version: int | None,
) -> Complaint:
    """Facility Manager records the cleaning staff/team name (plain text) and
    moves the complaint to In Progress. Cleaning staff work offline; the FM
    records the assignment in the portal."""
    ensure_complaint_version(complaint, expected_version)

    if complaint.status == ComplaintStatus.resolved:
        raise AppError(
            409,
            "Resolved complaints cannot be reassigned. The workflow is complete.",
            "invalid_transition",
        )
    if complaint.status == ComplaintStatus.rejected:
        raise AppError(
            409,
            "Rejected complaints cannot be assigned work.",
            "invalid_transition",
        )

    old_status = complaint.status
    old_assigned_to = complaint.assigned_to

    complaint.assigned_to = assigned_to
    complaint.work_assignment_notes = work_assignment_notes
    complaint.status = ComplaintStatus.in_progress
    touch(complaint)

    add_history(
        db,
        complaint,
        actor=fm,
        event_type=HistoryEvent.work_assigned.value,
        note=work_assignment_notes or f"Work assigned to {assigned_to}.",
        old_status=old_status.value,
        new_status=ComplaintStatus.in_progress.value,
        metadata={
            "assigned_to": assigned_to,
            "previous_assigned_to": old_assigned_to,
        },
    )

    db.commit()
    db.refresh(complaint)
    return complaint


def route_to_department(
    db: Session,
    complaint: Complaint,
    actor: User,
    department_id: int,
    note: str | None,
    expected_version: int | None,
) -> Complaint:
    """Super Admin manually routes (or re-routes) a complaint to a department.
    Complaints that matched no routing rule stay unassigned until this happens,
    so no Facility Manager can see them."""
    ensure_complaint_version(complaint, expected_version)

    if complaint.status in (ComplaintStatus.resolved, ComplaintStatus.rejected):
        raise AppError(
            409,
            "Closed complaints cannot be routed to another department.",
            "invalid_transition",
        )

    department = db.get(Department, department_id)
    if department is None or not department.is_active:
        raise AppError(422, "Please choose an active department.", "invalid_department")
    if complaint.department_id == department.id:
        raise AppError(409, "The complaint is already routed to that department.", "no_change")

    previous_department_id = complaint.department_id
    complaint.department_id = department.id
    touch(complaint)

    add_history(
        db,
        complaint,
        actor=actor,
        event_type=HistoryEvent.manually_routed.value,
        note=(note or "").strip() or f"Routed to {department.name}.",
        new_status=complaint.status.value,
        metadata={
            "department_id": department.id,
            "previous_department_id": previous_department_id,
        },
    )

    db.commit()
    db.refresh(complaint)
    return complaint


ALLOWED_TRANSITIONS = {
    ComplaintStatus.submitted: {ComplaintStatus.under_review, ComplaintStatus.rejected},
    ComplaintStatus.under_review: {ComplaintStatus.in_progress, ComplaintStatus.rejected},
    ComplaintStatus.in_progress: {ComplaintStatus.resolved},
}


def transition_status(
    db: Session,
    complaint: Complaint,
    actor: User,
    target: ComplaintStatus,
    note: str | None,
    resolution_note: str | None,
    expected_version: int | None,
) -> Complaint:
    ensure_complaint_version(complaint, expected_version)

    if complaint.status == target:
        raise AppError(409, "The complaint is already in that status.", "no_change")

    allowed = ALLOWED_TRANSITIONS.get(complaint.status, set())
    if target not in allowed:
        raise AppError(
            409,
            f"Cannot change status from {complaint.status.value} to {target.value}.",
            "invalid_transition",
        )

    clean_resolution_note: str | None = None
    if target == ComplaintStatus.resolved:
        clean_resolution_note = (resolution_note or "").strip()
        if not clean_resolution_note:
            raise AppError(
                422,
                "A resolution note is required before marking the complaint resolved.",
                "resolution_note_required",
            )

    old_status = complaint.status
    complaint.status = target
    complaint.version += 1
    complaint.updated_at = datetime.now(timezone.utc)

    if target == ComplaintStatus.resolved:
        complaint.resolution_note = clean_resolution_note
        complaint.resolved_at = datetime.now(timezone.utc)
        event_type = HistoryEvent.resolved.value
        history_note = (note or "").strip() or clean_resolution_note or "Complaint resolved."
        metadata = {"resolution_note": clean_resolution_note}
    elif target == ComplaintStatus.rejected:
        event_type = HistoryEvent.rejected.value
        history_note = (note or "").strip() or "Complaint rejected."
        metadata = {"rejection_note": note}
    else:
        event_type = HistoryEvent.status_changed.value
        history_note = (note or "").strip() or f"Status changed to {target.value}."
        metadata = None

    add_history(
        db,
        complaint,
        actor=actor,
        event_type=event_type,
        note=history_note,
        old_status=old_status.value,
        new_status=target.value,
        metadata=metadata,
    )

    db.commit()
    db.refresh(complaint)
    return complaint
