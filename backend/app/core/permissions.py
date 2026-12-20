from __future__ import annotations

import hmac
from collections.abc import Callable

from fastapi import Depends, Request
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.orm import Session

from app.core.exceptions import AppError
from app.core.security import ACCESS_COOKIE, CSRF_COOKIE, CSRF_HEADER, decode_access_token
from app.db.session import get_db
from app.models.complaint import Complaint
from app.models.enums import Role
from app.models.user import User

bearer_scheme = HTTPBearer(auto_error=False)
SAFE_METHODS = {"GET", "HEAD", "OPTIONS"}


def _unauthorized(message: str = "Authentication required.") -> AppError:
    return AppError(401, message, "unauthorized")


def get_current_user(
    request: Request,
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
    db: Session = Depends(get_db),
) -> User:
    token: str | None = None
    if credentials is not None:
        token = credentials.credentials
        request.state.auth_source = "bearer"
    else:
        token = request.cookies.get(ACCESS_COOKIE)
        request.state.auth_source = "cookie"

    if not token:
        raise _unauthorized()

    try:
        payload = decode_access_token(token)
        user_id = int(payload["sub"])
    except Exception:
        raise _unauthorized("Your session has expired. Please sign in again.") from None

    user = db.get(User, user_id)
    if user is None:
        raise _unauthorized("Your account no longer exists.")
    if not user.is_active:
        raise AppError(403, "This account has been deactivated.", "account_inactive")
    return user


def require_roles(*roles: Role) -> Callable[..., User]:
    allowed = set(roles)

    def dependency(user: User = Depends(get_current_user)) -> User:
        if user.role not in allowed:
            raise AppError(403, "You do not have permission to perform this action.", "forbidden")
        return user

    return dependency


def verify_csrf(request: Request) -> None:
    """Double-submit CSRF check for cookie-authenticated unsafe requests."""
    if request.headers.get("authorization"):
        return
    if request.method in SAFE_METHODS:
        return
    cookie_token = request.cookies.get(CSRF_COOKIE)
    header_token = request.headers.get(CSRF_HEADER)
    if not cookie_token or not header_token or not hmac.compare_digest(cookie_token, header_token):
        raise AppError(
            403,
            "Security token missing or invalid. Refresh the page and try again.",
            "csrf_failed",
        )


def can_view_complaint(user: User, complaint: Complaint) -> bool:
    if user.role == Role.super_admin:
        return True
    if complaint.reporter_id == user.id:
        return True
    return is_assigned_manager(user, complaint)


def can_view_assigned_to(user: User, complaint: Complaint) -> bool:
    if user.role == Role.super_admin:
        return True
    return is_assigned_manager(user, complaint)


def is_assigned_manager(user: User, complaint: Complaint) -> bool:
    """Facility Managers only work on complaints the Super Admin assigned to them."""
    return user.role == Role.facility_manager and complaint.assigned_manager_id == user.id
