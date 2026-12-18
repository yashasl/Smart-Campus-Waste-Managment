from __future__ import annotations

from conftest import PASSWORDS, bearer


def test_register_login_and_me(client, seed_data):
    response = client.post(
        "/api/v1/auth/register",
        json={
            "full_name": "New Reporter",
            "email": "New.Reporter@Campus.EDU",
            "password": "Report12345",
            "confirm_password": "Report12345",
        },
    )
    assert response.status_code == 201, response.text
    data = response.json()
    assert data["user"]["role"] == "user"
    assert data["user"]["email"] == "new.reporter@campus.edu"
    assert "password" not in data["user"]
    assert data["access_token"]
    assert "scw_access_token" in response.cookies
    assert "scw_csrf_token" in response.cookies

    me = client.get("/api/v1/auth/me", headers=bearer(data["access_token"]))
    assert me.status_code == 200
    assert me.json()["full_name"] == "New Reporter"

    login = client.post(
        "/api/v1/auth/login",
        json={"email": "new.reporter@campus.edu", "password": "Report12345"},
    )
    assert login.status_code == 200
    assert login.json()["user"]["role"] == "user"


def test_registration_cannot_choose_privileged_role(client):
    response = client.post(
        "/api/v1/auth/register",
        json={
            "full_name": "Sneaky Admin",
            "email": "sneaky@campus.edu",
            "password": "Sneaky12345",
            "confirm_password": "Sneaky12345",
            "role": "super_admin",
        },
    )
    assert response.status_code == 422
    assert response.json()["error"]["code"] == "validation_error"


def test_duplicate_email_is_case_insensitive(client, seed_data):
    response = client.post(
        "/api/v1/auth/register",
        json={
            "full_name": "Duplicate",
            "email": "SARA@campus.edu",
            "password": "Duplicate123",
            "confirm_password": "Duplicate123",
        },
    )
    assert response.status_code == 409
    assert response.json()["error"]["code"] == "email_exists"


def test_weak_password_and_mismatch_are_rejected(client):
    weak = client.post(
        "/api/v1/auth/register",
        json={
            "full_name": "Weak User",
            "email": "weak@campus.edu",
            "password": "password",
            "confirm_password": "password",
        },
    )
    assert weak.status_code == 422

    mismatch = client.post(
        "/api/v1/auth/register",
        json={
            "full_name": "Mismatch User",
            "email": "mismatch@campus.edu",
            "password": "Password123",
            "confirm_password": "Password124",
        },
    )
    assert mismatch.status_code == 422


def test_invalid_credentials_and_unauthorized_access(client, seed_data):
    bad = client.post(
        "/api/v1/auth/login",
        json={"email": seed_data["emails"]["user"], "password": "WrongPass123"},
    )
    assert bad.status_code == 401
    assert bad.json()["error"]["code"] == "invalid_credentials"

    anonymous = client.get("/api/v1/complaints/mine")
    assert anonymous.status_code == 401

    invalid_token = client.get("/api/v1/auth/me", headers=bearer("not-a-real-token"))
    assert invalid_token.status_code == 401


def test_cookie_logout_requires_csrf_and_clears_session(client, seed_data):
    login = client.post(
        "/api/v1/auth/login",
        json={"email": seed_data["emails"]["user"], "password": PASSWORDS["user"]},
    )
    assert login.status_code == 200
    csrf = client.cookies.get("scw_csrf_token")
    assert csrf

    no_csrf = client.post("/api/v1/auth/logout")
    assert no_csrf.status_code == 403
    assert no_csrf.json()["error"]["code"] == "csrf_failed"

    with_csrf = client.post("/api/v1/auth/logout", headers={"X-CSRF-Token": csrf})
    assert with_csrf.status_code == 200
    assert client.get("/api/v1/auth/me").status_code == 401


def test_inactive_account_cannot_login(client, seed_data):
    response = client.post(
        "/api/v1/auth/login",
        json={"email": "inactive.manager@campus.edu", "password": PASSWORDS["fm"]},
    )
    assert response.status_code == 403
    assert response.json()["error"]["code"] == "account_inactive"
