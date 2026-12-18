from __future__ import annotations

import threading
import time

from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.exceptions import AppError
from app.core.security import create_access_token, hash_password, new_csrf_token, verify_password
from app.models.enums import Role
from app.models.user import User
from app.schemas.auth import RegisterIn, UserOut
from app.schemas.management import FacilityManagerCreate


class LoginRateLimiter:
    def __init__(self) -> None:
        self._attempts: dict[str, list[float]] = {}
        self._lock = threading.Lock()

    def check(self, key: str) -> None:
        now = time.time()
        window = settings.login_rate_limit_window_seconds
        with self._lock:
            attempts = [t for t in self._attempts.get(key, []) if now - t < window]
            self._attempts[key] = attempts
            if len(attempts) >= settings.login_rate_limit_attempts:
                raise AppError(
                    429,
                    "Too many sign-in attempts. Please wait a few minutes and try again.",
                    "rate_limited",
                )

    def fail(self, key: str) -> None:
        with self._lock:
            self._attempts.setdefault(key, []).append(time.time())

    def reset(self, key: str) -> None:
        with self._lock:
            self._attempts.pop(key, None)


rate_limiter = LoginRateLimiter()


def normalize_email(email: str) -> str:
    return email.strip().lower()


def user_to_out(user: User) -> UserOut:
    return UserOut(
        id=user.id,
        full_name=user.full_name,
        email=user.email,
        role=user.role,
        department_id=user.department_id,
        department_name=user.department.name if user.department else None,
        is_active=user.is_active,
        created_at=user.created_at,
    )


def issue_token(user: User) -> tuple[str, str, int]:
    token = create_access_token(user.id, user.role.value)
    csrf = new_csrf_token()
    return token, csrf, settings.access_token_expire_minutes * 60


def register_user(db: Session, data: RegisterIn) -> User:
    email = normalize_email(data.email)
    existing = db.execute(select(User.id).where(User.email == email)).scalar_one_or_none()
    if existing:
        raise AppError(409, "An account with this email already exists.", "email_exists")

    user = User(
        full_name=data.full_name,
        email=email,
        password_hash=hash_password(data.password),
        role=Role.user,
        is_active=True,
    )
    db.add(user)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise AppError(409, "An account with this email already exists.", "email_exists") from None
    db.refresh(user)
    return user


def authenticate(db: Session, email: str, password: str, client_key: str) -> User:
    key = f"{client_key}:{normalize_email(email)}"
    rate_limiter.check(key)
    user = db.execute(
        select(User).where(User.email == normalize_email(email))
    ).scalar_one_or_none()
    if user is None or not verify_password(password, user.password_hash):
        rate_limiter.fail(key)
        raise AppError(401, "Incorrect email or password.", "invalid_credentials")
    if not user.is_active:
        raise AppError(403, "This account has been deactivated. Contact an administrator.", "account_inactive")
    rate_limiter.reset(key)
    return user


def create_facility_manager_account(db: Session, data: FacilityManagerCreate, department_exists: bool) -> User:
    if not department_exists:
        raise AppError(422, "The selected department does not exist.", "invalid_department")
    email = normalize_email(data.email)
    if db.execute(select(User.id).where(User.email == email)).scalar_one_or_none():
        raise AppError(409, "An account with this email already exists.", "email_exists")
    user = User(
        full_name=" ".join(data.full_name.split()),
        email=email,
        password_hash=hash_password(data.password),
        role=Role.facility_manager,
        department_id=data.department_id,
        is_active=data.is_active,
    )
    db.add(user)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise AppError(409, "An account with this email already exists.", "email_exists") from None
    db.refresh(user)
    return user
