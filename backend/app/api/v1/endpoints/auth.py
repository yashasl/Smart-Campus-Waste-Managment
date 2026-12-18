from __future__ import annotations

from fastapi import APIRouter, Depends, Request, Response, status
from sqlalchemy.orm import Session

from app.core.exceptions import AppError
from app.core.permissions import get_current_user, verify_csrf
from app.core.security import (
    clear_auth_cookies,
    hash_password,
    set_auth_cookies,
    verify_password,
)
from app.db.session import get_db
from app.models.user import User
from app.schemas.auth import LoginIn, ProfileUpdate, RegisterIn, TokenResponse, UserOut
from app.schemas.common import MessageOut
from app.services.auth_service import authenticate, issue_token, register_user, user_to_out

router = APIRouter(prefix="/auth", tags=["Authentication"])


@router.post("/register", response_model=TokenResponse, status_code=status.HTTP_201_CREATED)
def register(payload: RegisterIn, response: Response, db: Session = Depends(get_db)) -> TokenResponse:
    user = register_user(db, payload)
    token, csrf, expires_in = issue_token(user)
    set_auth_cookies(response, token, csrf)
    return TokenResponse(
        access_token=token,
        csrf_token=csrf,
        expires_in=expires_in,
        user=user_to_out(user),
    )


@router.post("/login", response_model=TokenResponse)
def login(
    payload: LoginIn,
    request: Request,
    response: Response,
    db: Session = Depends(get_db),
) -> TokenResponse:
    client_key = request.client.host if request.client else "unknown"
    user = authenticate(db, payload.email, payload.password, client_key)
    token, csrf, expires_in = issue_token(user)
    set_auth_cookies(response, token, csrf)
    return TokenResponse(
        access_token=token,
        csrf_token=csrf,
        expires_in=expires_in,
        user=user_to_out(user),
    )


@router.get("/me", response_model=UserOut)
def me(user: User = Depends(get_current_user)) -> UserOut:
    return user_to_out(user)


@router.patch("/me", response_model=UserOut)
def update_me(
    payload: ProfileUpdate,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
    _: None = Depends(verify_csrf),
) -> UserOut:
    data = payload.model_dump(exclude_unset=True)
    if data.get("full_name"):
        user.full_name = data["full_name"]
    if data.get("new_password"):
        if not data.get("current_password") or not verify_password(
            data["current_password"], user.password_hash
        ):
            raise AppError(422, "Your current password is incorrect.", "invalid_password")
        user.password_hash = hash_password(data["new_password"])
    db.commit()
    db.refresh(user)
    return user_to_out(user)


@router.post("/logout", response_model=MessageOut)
def logout(
    response: Response,
    user: User = Depends(get_current_user),
    _: None = Depends(verify_csrf),
) -> MessageOut:
    clear_auth_cookies(response)
    return MessageOut(message="Signed out.")
