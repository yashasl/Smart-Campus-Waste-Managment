from __future__ import annotations

from datetime import datetime

from sqlalchemy import and_, case, func, select
from sqlalchemy.orm import Session

from app.models.building import Building, CampusArea
from app.models.category import ComplaintCategory
from app.models.complaint import Complaint
from app.models.department import Department
from app.models.enums import ComplaintStatus, Priority, Role
from app.models.user import User
from app.schemas.complaint import ComplaintOut
from app.schemas.dashboard import (
    AnalyticsByCategoryOut,
    AnalyticsByDepartmentOut,
    AnalyticsHotspotsOut,
    AnalyticsOverviewOut,
    CategoryDistribution,
    DepartmentWorkload,
    FacilityManagerDashboardOut,
    Hotspot,
    SuperAdminDashboardOut,
    UserDashboardOut,
)
from app.services.complaint_service import serialize_complaint

RESOLVED = ComplaintStatus.resolved
SUBMITTED = ComplaintStatus.submitted
UNDER_REVIEW = ComplaintStatus.under_review
IN_PROGRESS = ComplaintStatus.in_progress


def _date_conditions(date_from: datetime | None, date_to: datetime | None) -> list:
    conditions = []
    if date_from is not None:
        conditions.append(Complaint.created_at >= date_from)
    if date_to is not None:
        conditions.append(Complaint.created_at < date_to)
    return conditions


def _avg_minutes_expr():
    return func.avg(
        func.extract("epoch", Complaint.resolved_at - Complaint.created_at) / 60.0
    )


def overview(db: Session, date_from: datetime | None = None, date_to: datetime | None = None) -> dict:
    conditions = _date_conditions(date_from, date_to)
    row = db.execute(
        select(
            func.count(Complaint.id),
            func.count(Complaint.id).filter(Complaint.status == SUBMITTED),
            func.count(Complaint.id).filter(Complaint.status == UNDER_REVIEW),
            func.count(Complaint.id).filter(Complaint.status == IN_PROGRESS),
            func.count(Complaint.id).filter(Complaint.status == RESOLVED),
            func.count(Complaint.id).filter(Complaint.status == ComplaintStatus.rejected),
            func.count(Complaint.id).filter(
                Complaint.priority.in_([Priority.high, Priority.urgent]),
                Complaint.status != RESOLVED,
            ),
            _avg_minutes_expr().filter(Complaint.resolved_at.is_not(None)),
        )
        .select_from(Complaint)
        .where(*conditions)
    ).one()

    (
        total,
        submitted,
        under_review,
        in_progress,
        resolved,
        rejected,
        high_urgent,
        avg_minutes,
    ) = row
    total = int(total or 0)
    resolved = int(resolved or 0)
    return {
        "total": total,
        "open": total - resolved,
        "submitted": int(submitted or 0),
        "under_review": int(under_review or 0),
        "in_progress": int(in_progress or 0),
        "resolved": resolved,
        "rejected": int(rejected or 0),
        "avg_resolution_minutes": round(float(avg_minutes), 1) if avg_minutes is not None else None,
        "resolution_rate": round((resolved / total) * 100, 1) if total else 0.0,
        "high_urgent_open": int(high_urgent or 0),
    }


def user_dashboard(db: Session, user: User) -> UserDashboardOut:
    row = db.execute(
        select(
            func.count(Complaint.id),
            func.count(Complaint.id).filter(Complaint.status == SUBMITTED),
            func.count(Complaint.id).filter(Complaint.status == UNDER_REVIEW),
            func.count(Complaint.id).filter(Complaint.status == IN_PROGRESS),
            func.count(Complaint.id).filter(Complaint.status == RESOLVED),
            func.count(Complaint.id).filter(Complaint.status == ComplaintStatus.rejected),
        )
        .select_from(Complaint)
        .where(Complaint.reporter_id == user.id)
    ).one()
    return UserDashboardOut(
        total=int(row[0] or 0),
        submitted=int(row[1] or 0),
        under_review=int(row[2] or 0),
        in_progress=int(row[3] or 0),
        resolved=int(row[4] or 0),
        rejected=int(row[5] or 0),
    )


def facility_manager_dashboard(db: Session, fm: User) -> FacilityManagerDashboardOut:
    row = db.execute(
        select(
            func.count(Complaint.id),
            func.count(Complaint.id).filter(Complaint.status == SUBMITTED),
            func.count(Complaint.id).filter(Complaint.status == UNDER_REVIEW),
            func.count(Complaint.id).filter(Complaint.status == IN_PROGRESS),
            func.count(Complaint.id).filter(Complaint.status == RESOLVED),
            func.count(Complaint.id).filter(Complaint.status == ComplaintStatus.rejected),
            func.count(Complaint.id).filter(
                Complaint.priority.in_([Priority.high, Priority.urgent]),
                Complaint.status != RESOLVED,
            ),
        )
        .select_from(Complaint)
        .where(Complaint.assigned_manager_id == fm.id)
    ).one()
    return FacilityManagerDashboardOut(
        total=int(row[0] or 0),
        submitted=int(row[1] or 0),
        under_review=int(row[2] or 0),
        in_progress=int(row[3] or 0),
        resolved=int(row[4] or 0),
        rejected=int(row[5] or 0),
        high_priority_open=int(row[6] or 0),
    )


def department_workload(
    db: Session, date_from: datetime | None = None, date_to: datetime | None = None
) -> list[DepartmentWorkload]:
    conditions = [Complaint.department_id == Department.id, *_date_conditions(date_from, date_to)]
    rows = db.execute(
        select(
            Department.id,
            Department.name,
            func.count(Complaint.id).filter(Complaint.status != RESOLVED),
            func.count(Complaint.id),
            func.count(Complaint.id).filter(Complaint.status == RESOLVED),
        )
        .select_from(Department)
        .outerjoin(Complaint, and_(*conditions))
        .where(Department.is_active.is_(True))
        .group_by(Department.id, Department.name)
        .order_by(func.count(Complaint.id).filter(Complaint.status != RESOLVED).desc(), Department.name)
    ).all()
    return [
        DepartmentWorkload(
            department_id=row[0],
            department_name=row[1],
            open_complaints=int(row[2] or 0),
            total_complaints=int(row[3] or 0),
            resolved_complaints=int(row[4] or 0),
        )
        for row in rows
    ]


def category_distribution(
    db: Session, date_from: datetime | None = None, date_to: datetime | None = None
) -> list[CategoryDistribution]:
    conditions = [
        Complaint.category_id == ComplaintCategory.id,
        *_date_conditions(date_from, date_to),
    ]
    rows = db.execute(
        select(
            ComplaintCategory.id,
            ComplaintCategory.name,
            func.count(Complaint.id),
            func.count(Complaint.id).filter(Complaint.status == RESOLVED),
        )
        .select_from(ComplaintCategory)
        .outerjoin(Complaint, and_(*conditions))
        .where(ComplaintCategory.is_active.is_(True))
        .group_by(ComplaintCategory.id, ComplaintCategory.name)
        .order_by(func.count(Complaint.id).desc(), ComplaintCategory.name)
    ).all()
    return [
        CategoryDistribution(
            category_id=row[0],
            category_name=row[1],
            total=int(row[2] or 0),
            resolved=int(row[3] or 0),
        )
        for row in rows
    ]


def hotspots(
    db: Session,
    date_from: datetime | None = None,
    date_to: datetime | None = None,
    limit: int = 20,
) -> list[Hotspot]:
    normalized_room = func.lower(func.trim(Complaint.room_area))
    conditions = _date_conditions(date_from, date_to)
    rows = db.execute(
        select(
            Building.id,
            Building.name,
            CampusArea.name,
            func.min(Complaint.room_area),
            func.count(Complaint.id),
            func.count(Complaint.id).filter(Complaint.status != RESOLVED),
        )
        .select_from(Complaint)
        .join(Building, Building.id == Complaint.building_id)
        .outerjoin(CampusArea, CampusArea.id == Complaint.campus_area_id)
        .where(*conditions)
        .group_by(Building.id, Building.name, CampusArea.id, CampusArea.name, normalized_room)
        .order_by(func.count(Complaint.id).desc(), Building.name)
        .limit(limit)
    ).all()
    return [
        Hotspot(
            building_id=row[0],
            building_name=row[1],
            area_name=row[2],
            room_area=row[3],
            total=int(row[4] or 0),
            open_complaints=int(row[5] or 0),
        )
        for row in rows
    ]


def super_admin_dashboard(db: Session, admin: User) -> SuperAdminDashboardOut:
    stats = overview(db)
    recent_rows = (
        db.execute(select(Complaint).order_by(Complaint.created_at.desc()).limit(8))
        .scalars()
        .unique()
        .all()
    )
    recent: list[ComplaintOut] = [
        serialize_complaint(item, admin, include_attachments=False) for item in recent_rows
    ]
    unassigned = db.execute(
        select(func.count(Complaint.id)).where(
            Complaint.assigned_manager_id.is_(None),
            Complaint.status.in_([ComplaintStatus.submitted, ComplaintStatus.under_review]),
        )
    ).scalar_one()
    return SuperAdminDashboardOut(
        unassigned=int(unassigned or 0),
        total=stats["total"],
        submitted=stats["submitted"],
        under_review=stats["under_review"],
        in_progress=stats["in_progress"],
        resolved=stats["resolved"],
        rejected=stats["rejected"],
        high_urgent_open=stats["high_urgent_open"],
        avg_resolution_minutes=stats["avg_resolution_minutes"],
        resolution_rate=stats["resolution_rate"],
        department_workload=department_workload(db),
        category_distribution=category_distribution(db),
        hotspots=hotspots(db, limit=8),
        recent=recent,
    )
