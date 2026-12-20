from __future__ import annotations

import enum


class Role(str, enum.Enum):
    user = "user"
    facility_manager = "facility_manager"
    super_admin = "super_admin"


class Priority(str, enum.Enum):
    low = "low"
    medium = "medium"
    high = "high"
    urgent = "urgent"


PRIORITY_WEIGHT = {
    Priority.low: 1,
    Priority.medium: 2,
    Priority.high: 3,
    Priority.urgent: 4,
}


class ComplaintStatus(str, enum.Enum):
    submitted = "submitted"
    under_review = "under_review"
    in_progress = "in_progress"
    resolved = "resolved"
    rejected = "rejected"


OPEN_STATUSES = (
    ComplaintStatus.submitted,
    ComplaintStatus.under_review,
    ComplaintStatus.in_progress,
)


class HistoryEvent(str, enum.Enum):
    submitted = "submitted"
    # Kept so history recorded before manual assignment still displays
    routed = "routed"
    routing_unmatched = "routing_unmatched"
    routing_ambiguous = "routing_ambiguous"
    manager_assigned = "manager_assigned"
    work_assigned = "work_assigned"
    status_changed = "status_changed"
    resolved = "resolved"
    rejected = "rejected"
