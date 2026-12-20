from __future__ import annotations

from datetime import datetime, timezone

from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.exceptions import AppError
from app.models.complaint import Complaint
from app.models.enums import ComplaintStatus, HistoryEvent, Role
from app.models.user import User
from app.services.complaint_service import (
    add_history,
    ensure_complaint_version,
    touch,
)


def assign_manager(
    db: Session,
    complaint: Complaint,
    admin: User,
    facility_manager_id: int,
    note: str | None,
    expected_version: int | None,
) -> Complaint:
    """Super Admin manually hands an open complaint to one Facility Manager.

    The complaint takes the manager's department. Assigning a newly submitted
    complaint also marks it Under Review, because the admin has reviewed it.
    """
    ensure_complaint_version(complaint, expected_version)

    if complaint.status in (ComplaintStatus.resolved, ComplaintStatus.rejected):
        raise AppError(
            409,
            "Closed complaints cannot be assigned to a Facility Manager.",
            "invalid_transition",
        )

    manager = db.get(User, facility_manager_id)
    if manager is None or manager.role != Role.facility_manager:
        raise AppError(422, "Please choose a valid Facility Manager.", "invalid_facility_manager")
    if not manager.is_active:
        raise AppError(422, "This Facility Manager account is inactive.", "invalid_facility_manager")
    if manager.department_id is None:
        raise AppError(
            422,
            "This Facility Manager has no department. Set one before assigning complaints.",
            "invalid_facility_manager",
        )
    if complaint.assigned_manager_id == manager.id:
        raise AppError(
            409,
            "This complaint is already assigned to that Facility Manager.",
            "already_assigned",
        )

    old_status = complaint.status
    previous_manager_id = complaint.assigned_manager_id

    complaint.assigned_manager_id = manager.id
    complaint.assigned_manager = manager
    complaint.department_id = manager.department_id
    complaint.department = manager.department
    if complaint.status == ComplaintStatus.submitted:
        complaint.status = ComplaintStatus.under_review
    touch(complaint)

    department_name = manager.department.name if manager.department else None
    clean_note = (note or "").strip() or None
    add_history(
        db,
        complaint,
        actor=admin,
        event_type=HistoryEvent.manager_assigned.value,
        note=clean_note or f"Assigned to {department_name or 'a Facility Manager'}.",
        old_status=old_status.value,
        new_status=complaint.status.value,
        metadata={
            "facility_manager_id": manager.id,
            "facility_manager_name": manager.full_name,
            "department_id": manager.department_id,
            "department_name": department_name,
            "previous_facility_manager_id": previous_manager_id,
        },
    )

    db.commit()
    db.refresh(complaint)
    return complaint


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
