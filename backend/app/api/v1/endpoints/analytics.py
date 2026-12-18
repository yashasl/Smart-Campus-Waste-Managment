from __future__ import annotations

from datetime import date

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.api.v1.endpoints.utils import parse_date_range
from app.core.permissions import require_roles
from app.db.session import get_db
from app.models.enums import Role
from app.models.user import User
from app.schemas.dashboard import (
    AnalyticsByCategoryOut,
    AnalyticsByDepartmentOut,
    AnalyticsHotspotsOut,
    AnalyticsOverviewOut,
)
from app.services.analytics_service import (
    category_distribution,
    department_workload,
    hotspots,
    overview,
)

router = APIRouter(prefix="/analytics", tags=["Analytics"])


@router.get("/overview", response_model=AnalyticsOverviewOut)
def analytics_overview(
    date_from: date | None = None,
    date_to: date | None = None,
    db: Session = Depends(get_db),
    admin: User = Depends(require_roles(Role.super_admin)),
) -> AnalyticsOverviewOut:
    start, end = parse_date_range(date_from, date_to)
    data = overview(db, start, end)
    return AnalyticsOverviewOut(date_from=start, date_to=end, **data)


@router.get("/by-department", response_model=AnalyticsByDepartmentOut)
def analytics_by_department(
    date_from: date | None = None,
    date_to: date | None = None,
    db: Session = Depends(get_db),
    admin: User = Depends(require_roles(Role.super_admin)),
) -> AnalyticsByDepartmentOut:
    start, end = parse_date_range(date_from, date_to)
    return AnalyticsByDepartmentOut(items=department_workload(db, start, end))


@router.get("/by-category", response_model=AnalyticsByCategoryOut)
def analytics_by_category(
    date_from: date | None = None,
    date_to: date | None = None,
    db: Session = Depends(get_db),
    admin: User = Depends(require_roles(Role.super_admin)),
) -> AnalyticsByCategoryOut:
    start, end = parse_date_range(date_from, date_to)
    return AnalyticsByCategoryOut(items=category_distribution(db, start, end))


@router.get("/hotspots", response_model=AnalyticsHotspotsOut)
def analytics_hotspots(
    date_from: date | None = None,
    date_to: date | None = None,
    limit: int = Query(20, ge=1, le=100),
    db: Session = Depends(get_db),
    admin: User = Depends(require_roles(Role.super_admin)),
) -> AnalyticsHotspotsOut:
    start, end = parse_date_range(date_from, date_to)
    return AnalyticsHotspotsOut(items=hotspots(db, start, end, limit=limit))
