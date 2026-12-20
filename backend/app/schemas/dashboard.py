from __future__ import annotations

from datetime import datetime

from pydantic import BaseModel

from app.schemas.complaint import ComplaintOut


class UserDashboardOut(BaseModel):
    total: int
    submitted: int
    under_review: int
    in_progress: int
    resolved: int
    rejected: int


class FacilityManagerDashboardOut(BaseModel):
    total: int
    submitted: int
    under_review: int
    in_progress: int
    resolved: int
    rejected: int
    high_priority_open: int


class DepartmentWorkload(BaseModel):
    department_id: int | None
    department_name: str
    open_complaints: int
    total_complaints: int
    resolved_complaints: int


class CategoryDistribution(BaseModel):
    category_id: int
    category_name: str
    total: int
    resolved: int


class Hotspot(BaseModel):
    building_id: int
    building_name: str
    area_name: str | None = None
    room_area: str
    total: int
    open_complaints: int


class SuperAdminDashboardOut(BaseModel):
    total: int
    submitted: int
    under_review: int
    in_progress: int
    resolved: int
    rejected: int
    high_urgent_open: int
    unassigned: int = 0
    avg_resolution_minutes: float | None
    resolution_rate: float
    department_workload: list[DepartmentWorkload]
    category_distribution: list[CategoryDistribution]
    hotspots: list[Hotspot]
    recent: list[ComplaintOut]


class AnalyticsOverviewOut(BaseModel):
    total: int
    open: int
    submitted: int
    under_review: int
    in_progress: int
    resolved: int
    rejected: int
    avg_resolution_minutes: float | None
    resolution_rate: float
    high_urgent_open: int
    date_from: datetime | None = None
    date_to: datetime | None = None


class AnalyticsByDepartmentOut(BaseModel):
    items: list[DepartmentWorkload]


class AnalyticsByCategoryOut(BaseModel):
    items: list[CategoryDistribution]


class AnalyticsHotspotsOut(BaseModel):
    items: list[Hotspot]
