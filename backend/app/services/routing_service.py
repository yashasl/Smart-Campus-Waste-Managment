from __future__ import annotations

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.category import CategoryDepartmentRule
from app.models.complaint import Complaint, ComplaintHistory
from app.models.department import Department
from app.models.enums import HistoryEvent


def route_complaint(db: Session, complaint: Complaint) -> tuple[int | None, str]:
    """Resolve a department using documented precedence.

    1. Active category->department rules; lowest numeric priority wins. If the
       winning priority maps to more than one department the result is ambiguous.
    2. The category's default department.
    3. The campus area's owning department.
    Otherwise the complaint remains in the admin "Needs Routing" queue.
    """
    rules = (
        db.execute(
            select(CategoryDepartmentRule)
            .join(Department, Department.id == CategoryDepartmentRule.department_id)
            .where(
                CategoryDepartmentRule.category_id == complaint.category_id,
                CategoryDepartmentRule.is_active.is_(True),
                Department.is_active.is_(True),
            )
            .order_by(CategoryDepartmentRule.priority.asc(), CategoryDepartmentRule.id.asc())
        )
        .scalars()
        .all()
    )

    department_id: int | None = None
    reason = ""

    if rules:
        winning_priority = rules[0].priority
        winning = [rule for rule in rules if rule.priority == winning_priority]
        unique_departments = {rule.department_id for rule in winning}
        if len(unique_departments) == 1:
            department_id = winning[0].department_id
            reason = f"category rule (priority {winning_priority})"
        else:
            db.add(
                ComplaintHistory(
                    complaint=complaint,
                    event_type=HistoryEvent.routing_ambiguous.value,
                    new_status=complaint.status.value,
                    note=(
                        "Multiple routing rules matched at the same priority. "
                        "Manual routing is required."
                    ),
                    event_metadata={
                        "priority": winning_priority,
                        "department_ids": sorted(unique_departments),
                    },
                )
            )
            return None, "ambiguous"

    if department_id is None and complaint.category.default_department_id:
        department = db.get(Department, complaint.category.default_department_id)
        if department and department.is_active:
            department_id = department.id
            reason = "category default department"

    if department_id is None and complaint.campus_area_id:
        area = complaint.campus_area
        if area is not None and area.department_id:
            department = db.get(Department, area.department_id)
            if department and department.is_active:
                department_id = department.id
                reason = "campus area mapping"

    if department_id is None:
        db.add(
            ComplaintHistory(
                complaint=complaint,
                event_type=HistoryEvent.routing_unmatched.value,
                new_status=complaint.status.value,
                note="No routing rule or location mapping matched. Manual routing is required.",
            )
        )
        return None, "unmatched"

    complaint.department_id = department_id
    department = db.get(Department, department_id)
    db.add(
        ComplaintHistory(
            complaint=complaint,
            event_type=HistoryEvent.routed.value,
            new_status=complaint.status.value,
            note=f"Automatically routed to {department.name} via {reason}.",
            event_metadata={"department_id": department_id, "reason": reason},
        )
    )
    return department_id, reason
