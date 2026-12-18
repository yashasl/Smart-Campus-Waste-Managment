from __future__ import annotations

import re

from conftest import PNG_BYTES, assign_work, bearer
from app.core.config import settings
from app.db.session import SessionLocal
from app.models.category import CategoryDepartmentRule


def test_create_complaint_with_photo_routes_department(client, seed_data, tokens, make_complaint):
    response = make_complaint(
        files=[("files", ("bin.png", PNG_BYTES, "image/png"))],
    )
    assert response.status_code == 201, response.text
    data = response.json()
    assert re.fullmatch(r"SWR-\d{4}-00001", data["reference"])
    assert data["status"] == "submitted"
    assert data["department"]["id"] == seed_data["departments"]["hsk"]
    assert data["attachments"] and data["attachments"][0]["content_type"] == "image/png"
    assert data["version"] == 1
    assert data["assigned_to"] is None

    detail = client.get(
        f"/api/v1/complaints/{data['id']}", headers=bearer(tokens["user"])
    )
    assert detail.status_code == 200

    history = client.get(
        f"/api/v1/complaints/{data['id']}/history", headers=bearer(tokens["user"])
    )
    assert history.status_code == 200
    event_types = [item["event_type"] for item in history.json()]
    assert "submitted" in event_types
    assert "routed" in event_types

    attachment = data["attachments"][0]
    download = client.get(attachment["url"], headers=bearer(tokens["user"]))
    assert download.status_code == 200
    assert download.headers["content-type"].startswith("image/png")

    unauthorized = client.get(attachment["url"], headers=bearer(tokens["user2"]))
    assert unauthorized.status_code == 404


def test_custom_location_and_invalid_location_validation(client, seed_data, tokens, make_complaint):
    missing = make_complaint(
        building_id=seed_data["buildings"]["custom"],
        campus_area_id=None,
        floor_id=None,
    )
    assert missing.status_code == 422
    assert missing.json()["error"]["code"] == "custom_location_required"

    valid = make_complaint(
        building_id=seed_data["buildings"]["custom"],
        campus_area_id=None,
        floor_id=None,
        custom_location="Behind the sports complex, near gate 2",
    )
    assert valid.status_code == 201
    assert valid.json()["custom_location"].startswith("Behind the sports complex")

    wrong_area = make_complaint(campus_area_id=seed_data["areas"]["canteen"])
    assert wrong_area.status_code == 422
    assert wrong_area.json()["error"]["code"] == "invalid_area"

    inactive_category = make_complaint(category_id=seed_data["categories"]["inactive"])
    assert inactive_category.status_code == 422
    assert inactive_category.json()["error"]["code"] == "invalid_category"

    missing_field = make_complaint(title="")
    assert missing_field.status_code == 422


def test_unmatched_routing_leaves_complaint_without_department(
    client, seed_data, tokens, make_complaint
):
    response = make_complaint(
        category_id=seed_data["categories"]["other"],
        building_id=seed_data["buildings"]["custom"],
        campus_area_id=None,
        floor_id=None,
        custom_location="Open ground behind the sports complex",
    )
    assert response.status_code == 201, response.text
    data = response.json()
    assert data["department"] is None
    assert data["status"] == "submitted"

    history = client.get(
        f"/api/v1/complaints/{data['id']}/history", headers=bearer(tokens["admin"])
    ).json()
    assert any(item["event_type"] == "routing_unmatched" for item in history)

    queue = client.get(
        "/api/v1/complaints?status=submitted", headers=bearer(tokens["admin"])
    )
    assert queue.status_code == 200
    assert [item["id"] for item in queue.json()["items"]] == [data["id"]]


def test_ambiguous_routing_leaves_complaint_unrouted(
    client, seed_data, tokens, make_complaint
):
    db = SessionLocal()
    try:
        db.add(
            CategoryDepartmentRule(
                category_id=seed_data["categories"]["bin"],
                department_id=seed_data["departments"]["caf"],
                priority=10,
            )
        )
        db.commit()
    finally:
        db.close()

    response = make_complaint()
    assert response.status_code == 201, response.text
    assert response.json()["department"] is None
    history = client.get(
        f"/api/v1/complaints/{response.json()['id']}/history",
        headers=bearer(tokens["admin"]),
    ).json()
    assert any(item["event_type"] == "routing_ambiguous" for item in history)


def test_upload_validation_and_transaction_rollback(
    client, seed_data, tokens, make_complaint, monkeypatch
):
    text = make_complaint(files=[("files", ("notes.txt", b"hello", "text/plain"))])
    assert text.status_code == 415

    mismatch = make_complaint(
        files=[("files", ("photo.png", b"\xff\xd8\xff\xe0fakejpeg", "image/png"))]
    )
    assert mismatch.status_code == 415
    assert mismatch.json()["error"]["code"] == "mime_mismatch"

    too_many = make_complaint(
        files=[
            ("files", (f"photo{i}.png", PNG_BYTES, "image/png")) for i in range(4)
        ]
    )
    assert too_many.status_code == 422
    assert too_many.json()["error"]["code"] == "too_many_attachments"

    monkeypatch.setattr(settings, "max_upload_mb", 1)
    oversized = make_complaint(
        files=[("files", ("large.png", PNG_BYTES + b"x" * (1024 * 1024 + 10), "image/png"))]
    )
    assert oversized.status_code == 413
    assert oversized.json()["error"]["code"] == "file_too_large"

    mine = client.get("/api/v1/complaints/mine", headers=bearer(tokens["user"]))
    assert mine.status_code == 200
    assert mine.json()["total"] == 0


def test_ownership_and_role_visibility(client, seed_data, tokens, make_complaint):
    response = make_complaint()
    complaint_id = response.json()["id"]

    assert (
        client.get(
            f"/api/v1/complaints/{complaint_id}", headers=bearer(tokens["user2"])
        ).status_code
        == 404
    )
    # Facility manager of another department cannot see it
    assert (
        client.get(
            f"/api/v1/complaints/{complaint_id}", headers=bearer(tokens["fm2"])
        ).status_code
        == 404
    )
    # Facility manager of the owning department can see it
    assert (
        client.get(
            f"/api/v1/complaints/{complaint_id}", headers=bearer(tokens["fm"])
        ).status_code
        == 200
    )
    assert (
        client.get(
            f"/api/v1/complaints/{complaint_id}", headers=bearer(tokens["admin"])
        ).status_code
        == 200
    )

    # Users cannot reassign work; the FM-only endpoint rejects them
    forbidden = assign_work(client, tokens, complaint_id, "Blessing Cleaners", role="user")
    assert forbidden.status_code == 403

    user_list = client.get("/api/v1/complaints", headers=bearer(tokens["user"]))
    assert user_list.status_code == 403

    fm_list = client.get("/api/v1/complaints", headers=bearer(tokens["fm"]))
    assert fm_list.status_code == 200
    assert fm_list.json()["total"] == 1


def test_list_access_rules(client, seed_data, tokens, make_complaint):
    make_complaint()

    department_id = seed_data["departments"]["hsk"]
    assert (
        client.get(
            f"/api/v1/complaints?department_id={department_id}",
            headers=bearer(tokens["fm"]),
        ).status_code
        == 200
    )
    assert (
        client.get(
            f"/api/v1/complaints?department_id={department_id}",
            headers=bearer(tokens["fm2"]),
        ).status_code
        == 403
    )
    assert (
        client.get(
            f"/api/v1/complaints?department_id={department_id}",
            headers=bearer(tokens["admin"]),
        ).status_code
        == 200
    )


def test_pagination_search_and_filters(client, seed_data, tokens, make_complaint):
    titles = ["Bin one", "Bin two", "Bin three", "Bin four", "Bin five"]
    for title in titles:
        response = make_complaint(title=title)
        assert response.status_code == 201, response.text

    page = client.get(
        "/api/v1/complaints/mine?page=2&page_size=2", headers=bearer(tokens["user"])
    )
    assert page.status_code == 200
    assert page.json()["total"] == 5
    assert page.json()["pages"] == 3
    assert len(page.json()["items"]) == 2

    search = client.get(
        "/api/v1/complaints/mine?search=Bin%20three", headers=bearer(tokens["user"])
    )
    assert search.json()["total"] == 1

    submitted = client.get(
        "/api/v1/complaints/mine?status=submitted", headers=bearer(tokens["user"])
    )
    assert submitted.json()["total"] == 5

    admin_filtered = client.get(
        "/api/v1/complaints?priority=high&building_id=%s" % seed_data["buildings"]["a"],
        headers=bearer(tokens["admin"]),
    )
    assert admin_filtered.status_code == 200
    assert admin_filtered.json()["total"] == 5
