from __future__ import annotations

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.core.permissions import require_roles
from app.db.session import get_db
from app.models.enums import Role
from app.models.user import User
from app.schemas.dashboard import FacilityManagerDashboardOut, SuperAdminDashboardOut, UserDashboardOut
from app.services.analytics_service import facility_manager_dashboard, super_admin_dashboard, user_dashboard

router = APIRouter(prefix="/dashboard", tags=["Dashboards"])


@router.get("/user", response_model=UserDashboardOut)
def get_user_dashboard(
    db: Session = Depends(get_db),
    user: User = Depends(require_roles(Role.user)),
) -> UserDashboardOut:
    return user_dashboard(db, user)


@router.get("/facility-manager", response_model=FacilityManagerDashboardOut)
def get_facility_manager_dashboard(
    db: Session = Depends(get_db),
    user: User = Depends(require_roles(Role.facility_manager)),
) -> FacilityManagerDashboardOut:
    return facility_manager_dashboard(db, user)


@router.get("/super-admin", response_model=SuperAdminDashboardOut)
def get_super_admin_dashboard(
    db: Session = Depends(get_db),
    user: User = Depends(require_roles(Role.super_admin)),
) -> SuperAdminDashboardOut:
    return super_admin_dashboard(db, user)
