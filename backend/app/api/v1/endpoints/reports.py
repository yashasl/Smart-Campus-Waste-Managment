from __future__ import annotations

import csv
import io
from datetime import date, datetime, timezone
from typing import Literal

from fastapi import APIRouter, Depends, Query
from fastapi.responses import Response
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.v1.endpoints.utils import parse_date_range
from app.core.permissions import require_roles
from app.db.session import get_db
from app.models.complaint import Complaint
from app.models.enums import ComplaintStatus, Priority, Role
from app.models.user import User
from app.services.complaint_service import apply_complaint_filters

router = APIRouter(prefix="/reports", tags=["Reports"])

CSV_COLUMNS = [
    "reference",
    "title",
    "status",
    "priority",
    "category",
    "building",
    "area",
    "floor",
    "room_area",
    "custom_location",
    "nearby_landmark",
    "department",
    "facility_manager",
    "assigned_to",
    "reporter",
    "reporter_email",
    "created_at",
    "resolved_at",
    "resolution_minutes",
    "resolution_note",
]


@router.get("/complaints.csv")
def export_complaints_csv(
    status_filter: ComplaintStatus | None = Query(default=None, alias="status"),
    category_id: int | None = None,
    priority: Priority | None = None,
    building_id: int | None = None,
    department_id: int | None = None,
    assigned_manager_id: int | None = None,
    unassigned: bool = False,
    date_from: date | None = None,
    date_to: date | None = None,
    search: str | None = Query(default=None, max_length=200),
    sort_by: Literal["created_at", "updated_at", "priority", "status", "reference"] = "created_at",
    sort_dir: Literal["asc", "desc"] = "desc",
    db: Session = Depends(get_db),
    admin: User = Depends(require_roles(Role.super_admin)),
) -> Response:
    start, end = parse_date_range(date_from, date_to)
    stmt = apply_complaint_filters(
        select(Complaint),
        status=status_filter,
        category_id=category_id,
        priority=priority,
        building_id=building_id,
        department_id=department_id,
        assigned_manager_id=assigned_manager_id,
        unassigned=unassigned,
        date_from=start,
        date_to=end,
        search=search,
    )
    if sort_by == "created_at":
        order = Complaint.created_at
    else:
        order = Complaint.created_at
    ordered = stmt.order_by(order.desc() if sort_dir == "desc" else order.asc())
    rows = db.execute(ordered).scalars().unique().all()

    buffer = io.StringIO()
    buffer.write("\ufeff")
    writer = csv.writer(buffer)
    writer.writerow(CSV_COLUMNS)
    for item in rows:
        resolution_minutes = ""
        if item.resolved_at is not None:
            delta = item.resolved_at - item.created_at
            resolution_minutes = round(delta.total_seconds() / 60, 1)
        writer.writerow(
            [
                item.reference,
                item.title,
                item.status.value,
                item.priority.value,
                item.category.name if item.category else "",
                item.building.name if item.building else "",
                item.campus_area.name if item.campus_area else "",
                item.floor.name if item.floor else "",
                item.room_area,
                item.custom_location or "",
                item.nearby_landmark or "",
                item.department.name if item.department else "",
                item.assigned_manager.full_name if item.assigned_manager else "Unassigned",
                item.assigned_to or "",
                item.reporter.full_name if item.reporter else "",
                item.reporter.email if item.reporter else "",
                item.created_at.isoformat(),
                item.resolved_at.isoformat() if item.resolved_at else "",
                resolution_minutes,
                item.resolution_note or "",
            ]
        )

    filename = f"smart-campus-complaints-{datetime.now(timezone.utc):%Y%m%d}.csv"
    return Response(
        content=buffer.getvalue(),
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )
