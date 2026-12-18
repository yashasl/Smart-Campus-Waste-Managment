from __future__ import annotations

from fastapi import APIRouter

from app.api.v1.endpoints import admin, analytics, auth, complaints, config, dashboard, reports

api_router = APIRouter()
api_router.include_router(auth.router)
api_router.include_router(complaints.router)
api_router.include_router(dashboard.router)
api_router.include_router(analytics.router)
api_router.include_router(reports.router)
api_router.include_router(config.router)
api_router.include_router(admin.router)
