from __future__ import annotations

import json
import os
import tempfile
from pathlib import Path

import pytest
from dotenv import dotenv_values
from sqlalchemy import text

PROJECT_ROOT = Path(__file__).resolve().parents[2]
ENV_FILE = PROJECT_ROOT / ".env"
file_env = dotenv_values(ENV_FILE) if ENV_FILE.exists() else {}

TEST_DATABASE_URL = (
    os.environ.get("TEST_DATABASE_URL")
    or file_env.get("TEST_DATABASE_URL")
    or "postgresql+psycopg://smartcampus:smartcampus@localhost:5432/smart_campus_test"
)
if not TEST_DATABASE_URL.rsplit("/", 1)[-1].split("?")[0].endswith("_test"):
    raise RuntimeError(
        "Refusing to run tests: TEST_DATABASE_URL must point to a database whose name ends with '_test'."
    )

UPLOAD_DIR = Path(tempfile.mkdtemp(prefix="scw-test-uploads-"))
os.environ["DATABASE_URL"] = TEST_DATABASE_URL
os.environ["UPLOAD_DIR"] = str(UPLOAD_DIR)
os.environ["SECRET_KEY"] = "test-secret-key-that-is-long-enough-for-tests"
os.environ["APP_ENV"] = "test"
os.environ["COOKIE_SECURE"] = "false"
os.environ["LOGIN_RATE_LIMIT_ATTEMPTS"] = "100"
os.environ["MAX_UPLOAD_MB"] = "5"
os.environ["MAX_ATTACHMENTS"] = "3"

from fastapi.testclient import TestClient  # noqa: E402

from app.core.security import create_access_token, hash_password  # noqa: E402
from app.db.base import Base  # noqa: E402
from app.db.session import SessionLocal, engine  # noqa: E402
from app.main import app  # noqa: E402
from app.models.building import Building, CampusArea, Floor  # noqa: E402
from app.models.category import ComplaintCategory  # noqa: E402
from app.models.department import Department  # noqa: E402
from app.models.enums import Priority, Role  # noqa: E402
from app.models.user import User  # noqa: E402

PNG_BYTES = (
    b"\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR\x00\x00\x00\x01\x00\x00\x00\x01"
    b"\x08\x06\x00\x00\x00\x1f\x15\xc4\x89\x00\x00\x00\nIDATx\x9cc\x00\x01"
    b"\x00\x00\x05\x00\x01\r\n-\xb4\x00\x00\x00\x00IEND\xaeB`\x82"
)

PASSWORDS = {
    "admin": "AdminPass123",
    "fm": "ManagerPass123",
    "fm2": "ManagerPass123",
    "user": "UserPass12345",
    "user2": "UserPass12345",
}


@pytest.fixture(scope="session", autouse=True)
def prepare_database():
    Base.metadata.drop_all(bind=engine)
    Base.metadata.create_all(bind=engine)
    yield
    Base.metadata.drop_all(bind=engine)


@pytest.fixture(autouse=True)
def clean_database():
    tables = ", ".join(Base.metadata.tables.keys())
    with engine.begin() as connection:
        connection.execute(text(f"TRUNCATE {tables} RESTART IDENTITY CASCADE"))
    for item in UPLOAD_DIR.glob("*"):
        if item.is_file():
            item.unlink(missing_ok=True)
    yield


@pytest.fixture
def client():
    with TestClient(app) as test_client:
        yield test_client


@pytest.fixture
def seed_data():
    db = SessionLocal()
    try:
        hsk = Department(name="Housekeeping & Sanitation", code="HSK")
        caf = Department(name="Cafeteria & Food Services", code="CAF")
        itew = Department(name="IT & E-Waste", code="ITEW")
        db.add_all([hsk, caf, itew])
        db.flush()

        block_a = Building(name="Block A", code="A")
        block_b = Building(name="Block B", code="B")
        custom = Building(name="Custom Location", code="CUSTOM", is_custom=True)
        db.add_all([block_a, block_b, custom])
        db.flush()

        cse = CampusArea(building_id=block_a.id, department_id=hsk.id, name="CSE", code="CSE")
        canteen = CampusArea(building_id=block_b.id, department_id=caf.id, name="Canteen", code="CANT")
        db.add_all([cse, canteen])
        ground = Floor(building_id=block_a.id, name="Ground Floor", sort_order=0)
        db.add(ground)

        bin_cat = ComplaintCategory(
            name="Overflowing Bin", default_department_id=hsk.id, default_priority=Priority.high
        )
        food_cat = ComplaintCategory(
            name="Food Waste", default_department_id=caf.id, default_priority=Priority.medium
        )
        other_cat = ComplaintCategory(name="Other", default_priority=Priority.low)
        inactive_cat = ComplaintCategory(name="Inactive Category", is_active=False)
        db.add_all([bin_cat, food_cat, other_cat, inactive_cat])
        db.flush()

        admin = User(
            full_name="Campus Admin",
            email="admin@campus.edu",
            password_hash=hash_password(PASSWORDS["admin"]),
            role=Role.super_admin,
            is_active=True,
        )
        fm = User(
            full_name="Fiona Manager",
            email="fiona.manager@campus.edu",
            password_hash=hash_password(PASSWORDS["fm"]),
            role=Role.facility_manager,
            department_id=hsk.id,
            is_active=True,
        )
        fm2 = User(
            full_name="Rita Manager",
            email="rita.manager@campus.edu",
            password_hash=hash_password(PASSWORDS["fm2"]),
            role=Role.facility_manager,
            department_id=caf.id,
            is_active=True,
        )
        inactive_fm = User(
            full_name="Inactive Manager",
            email="inactive.manager@campus.edu",
            password_hash=hash_password(PASSWORDS["fm"]),
            role=Role.facility_manager,
            department_id=hsk.id,
            is_active=False,
        )
        user = User(
            full_name="Sara Reporter",
            email="sara@campus.edu",
            password_hash=hash_password(PASSWORDS["user"]),
            role=Role.user,
            is_active=True,
        )
        user2 = User(
            full_name="Nikhil Reporter",
            email="nikhil@campus.edu",
            password_hash=hash_password(PASSWORDS["user2"]),
            role=Role.user,
            is_active=True,
        )
        db.add_all([admin, fm, fm2, inactive_fm, user, user2])
        db.commit()

        return {
            "departments": {"hsk": hsk.id, "caf": caf.id, "itew": itew.id},
            "buildings": {"a": block_a.id, "b": block_b.id, "custom": custom.id},
            "areas": {"cse": cse.id, "canteen": canteen.id},
            "floors": {"ground": ground.id},
            "categories": {
                "bin": bin_cat.id,
                "food": food_cat.id,
                "other": other_cat.id,
                "inactive": inactive_cat.id,
            },
            "users": {
                "admin": admin.id,
                "fm": fm.id,
                "fm2": fm2.id,
                "inactive_fm": inactive_fm.id,
                "user": user.id,
                "user2": user2.id,
            },
            "emails": {
                "admin": admin.email,
                "fm": fm.email,
                "fm2": fm2.email,
                "user": user.email,
                "user2": user2.email,
            },
        }
    finally:
        db.close()


def bearer(token: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {token}"}


@pytest.fixture
def tokens(seed_data):
    """Bearer tokens for fast role setup; login itself is covered in test_auth."""
    return {
        role: create_access_token(seed_data["users"][role], role)
        for role in ("admin", "fm", "fm2", "user", "user2")
    }


@pytest.fixture
def make_complaint(client, seed_data, tokens):
    def _make(
        role: str = "user",
        *,
        files: list | None = None,
        **overrides,
    ):
        payload = {
            "title": "Overflowing bin near lab",
            "description": "The bin outside the CSE lab is overflowing and blocking the corridor.",
            "category_id": seed_data["categories"]["bin"],
            "priority": "high",
            "building_id": seed_data["buildings"]["a"],
            "campus_area_id": seed_data["areas"]["cse"],
            "floor_id": seed_data["floors"]["ground"],
            "room_area": "CSE Lab 1",
            "nearby_landmark": "Near the main stairs",
        }
        payload.update(overrides)
        request_kwargs = {
            "data": {"payload": json.dumps(payload)},
            "headers": bearer(tokens[role]),
        }
        if files:
            request_kwargs["files"] = files
        return client.post("/api/v1/complaints", **request_kwargs)

    return _make


@pytest.fixture
def make_assigned_complaint(client, seed_data, tokens, make_complaint):
    """Create a complaint and have the Super Admin assign it to a Facility Manager."""

    def _make(manager: str = "fm", **overrides):
        created = make_complaint(**overrides)
        assert created.status_code == 201, created.text
        assigned = assign_manager(client, tokens, created.json()["id"], seed_data["users"][manager])
        assert assigned.status_code == 200, assigned.text
        return assigned.json()

    return _make


def assign_work(client, tokens, complaint_id, assigned_to, *, version=None, notes=None, role="fm"):
    body = {"assigned_to": assigned_to}
    if version is not None:
        body["expected_version"] = version
    if notes is not None:
        body["work_assignment_notes"] = notes
    return client.patch(
        f"/api/v1/complaints/{complaint_id}/work-assignment",
        json=body,
        headers=bearer(tokens[role]),
    )


def advance(client, tokens, complaint_id, target, *, version=None, note=None, resolution_note=None, role="fm"):
    body = {"status": target}
    if version is not None:
        body["expected_version"] = version
    if note:
        body["note"] = note
    if resolution_note:
        body["resolution_note"] = resolution_note
    return client.patch(
        f"/api/v1/complaints/{complaint_id}/status",
        json=body,
        headers=bearer(tokens[role]),
    )


def assign_manager(client, tokens, complaint_id, manager_id, *, version=None, note=None, role="admin"):
    body = {"facility_manager_id": manager_id}
    if version is not None:
        body["expected_version"] = version
    if note is not None:
        body["note"] = note
    return client.patch(
        f"/api/v1/complaints/{complaint_id}/assign-manager",
        json=body,
        headers=bearer(tokens[role]),
    )
