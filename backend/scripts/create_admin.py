"""Securely bootstrap a Super Admin account. No default password is shipped.

Usage (from the backend directory):
    python scripts/create_admin.py --full-name "Campus Admin" --email admin@campus.edu

The password is prompted securely. You may also set the ADMIN_PASSWORD environment
variable for non-interactive provisioning. Use --update-password to rotate the
password of an existing administrator.
"""
from __future__ import annotations

import argparse
import getpass
import os
import sys
from pathlib import Path

BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from sqlalchemy import select  # noqa: E402

from app.core.security import hash_password  # noqa: E402
from app.db.session import SessionLocal  # noqa: E402
from app.models.enums import Role  # noqa: E402
from app.models.user import User  # noqa: E402
from app.schemas.auth import validate_password_strength  # noqa: E402


def prompt_password() -> str:
    env_password = os.environ.get("ADMIN_PASSWORD")
    if env_password:
        return env_password
    password = getpass.getpass("Super Admin password: ")
    confirm = getpass.getpass("Confirm password: ")
    if password != confirm:
        raise SystemExit("Passwords do not match.")
    return password


def main() -> None:
    parser = argparse.ArgumentParser(description="Create the first Smart Campus Super Admin.")
    parser.add_argument("--full-name", required=True)
    parser.add_argument("--email", required=True)
    parser.add_argument("--password", help="Prefer the secure prompt instead of this flag.")
    parser.add_argument("--update-password", action="store_true")
    args = parser.parse_args()

    email = args.email.strip().lower()
    password = args.password or prompt_password()
    try:
        validate_password_strength(password)
    except ValueError as exc:
        raise SystemExit(f"Password rejected: {exc}") from None

    db = SessionLocal()
    try:
        existing = db.execute(select(User).where(User.email == email)).scalar_one_or_none()
        if existing is not None:
            if existing.role != Role.super_admin:
                raise SystemExit("That email belongs to a non-Super Admin account. Use another email.")
            if not args.update_password:
                raise SystemExit(
                    "A Super Admin with this email already exists. Use --update-password to rotate it."
                )
            existing.password_hash = hash_password(password)
            existing.is_active = True
            db.commit()
            print(f"Password rotated for Super Admin {email}.")
            return

        user = User(
            full_name=" ".join(args.full_name.split()),
            email=email,
            password_hash=hash_password(password),
            role=Role.super_admin,
            is_active=True,
        )
        db.add(user)
        db.commit()
        print(f"Super Admin created: {email} (id={user.id})")
    except Exception:
        db.rollback()
        raise
    finally:
        db.close()


if __name__ == "__main__":
    main()
