from __future__ import annotations

from datetime import datetime, timedelta, timezone

from conftest import assign_work, bearer, advance
from app.db.session import SessionLocal
from app.models.complaint import Complaint


def _resolve_complaint(client, seed_data, tokens, make_assigned_complaint, minutes_ago=90):
    complaint = make_assigned_complaint("fm")
    # Work assignment records the cleaning staff/team name and starts the work
    assert (
        assign_work(client, tokens, complaint["id"], "Day Shift Crew").status_code == 200
    )

    db = SessionLocal()
    try:
        row = db.get(Complaint, complaint["id"])
        row.created_at = datetime.now(timezone.utc) - timedelta(minutes=minutes_ago)
        db.commit()
    finally:
        db.close()

    resolved = advance(
        client,
        tokens,
        complaint["id"],
        "resolved",
        resolution_note="Cleaned and verified.",
    )
    assert resolved.status_code == 200, resolved.text
    return resolved.json()


def test_dashboards_and_analytics_use_real_data(
    client, seed_data, tokens, make_complaint, make_assigned_complaint
):
    resolved = _resolve_complaint(
        client, seed_data, tokens, make_assigned_complaint, minutes_ago=90
    )
    other_reporter = make_complaint(
        role="user2",
        title="Litter outside Block B",
        category_id=seed_data["categories"]["other"],
        building_id=seed_data["buildings"]["b"],
        campus_area_id=None,
        floor_id=None,
        room_area="Corridor near the library",
    )
    assert other_reporter.status_code == 201, other_reporter.text

    user_dash = client.get("/api/v1/dashboard/user", headers=bearer(tokens["user"]))
    assert user_dash.status_code == 200
    assert user_dash.json() == {
        "total": 1,
        "submitted": 0,
        "under_review": 0,
        "in_progress": 0,
        "resolved": 1,
        "rejected": 0,
    }

    fm_dash = client.get(
        "/api/v1/dashboard/facility-manager", headers=bearer(tokens["fm"])
    )
    assert fm_dash.status_code == 200
    fm_data = fm_dash.json()
    assert fm_data["total"] == 1
    assert fm_data["resolved"] == 1
    assert fm_data["submitted"] == 0
    assert fm_data["high_priority_open"] == 0

    other_fm_dash = client.get(
        "/api/v1/dashboard/facility-manager", headers=bearer(tokens["fm2"])
    )
    assert other_fm_dash.status_code == 200
    assert other_fm_dash.json()["total"] == 0

    admin = client.get("/api/v1/dashboard/super-admin", headers=bearer(tokens["admin"]))
    assert admin.status_code == 200, admin.text
    admin_data = admin.json()
    assert admin_data["total"] == 2
    assert admin_data["resolved"] == 1
    assert admin_data["submitted"] == 1
    assert admin_data["unassigned"] == 1
    assert admin_data["high_urgent_open"] >= 1
    assert 88 <= admin_data["avg_resolution_minutes"] <= 92
    assert admin_data["resolution_rate"] == 50.0
    assert admin_data["department_workload"]
    hsk = next(
        item
        for item in admin_data["department_workload"]
        if item["department_id"] == seed_data["departments"]["hsk"]
    )
    assert hsk["total_complaints"] == 1
    assert hsk["resolved_complaints"] == 1
    assert any(
        item["category_id"] == seed_data["categories"]["bin"]
        for item in admin_data["category_distribution"]
    )
    assert admin_data["hotspots"]
    assert admin_data["recent"][0]["title"]
    assert admin_data["recent"][0]["id"] != resolved["id"] or len(admin_data["recent"]) == 2

    overview = client.get("/api/v1/analytics/overview", headers=bearer(tokens["admin"]))
    assert overview.status_code == 200
    overview_data = overview.json()
    assert overview_data["total"] == 2
    assert overview_data["open"] == 1
    assert overview_data["resolved"] == 1
    assert overview_data["avg_resolution_minutes"] is not None
    assert overview_data["high_urgent_open"] >= 1

    by_department = client.get(
        "/api/v1/analytics/by-department", headers=bearer(tokens["admin"])
    )
    assert by_department.status_code == 200
    assert any(
        item["department_id"] == seed_data["departments"]["hsk"]
        and item["resolved_complaints"] == 1
        for item in by_department.json()["items"]
    )

    by_category = client.get(
        "/api/v1/analytics/by-category", headers=bearer(tokens["admin"])
    )
    assert by_category.status_code == 200
    bin_row = next(
        item
        for item in by_category.json()["items"]
        if item["category_id"] == seed_data["categories"]["bin"]
    )
    assert bin_row["total"] == 1
    assert bin_row["resolved"] == 1

    hotspots = client.get("/api/v1/analytics/hotspots", headers=bearer(tokens["admin"]))
    assert hotspots.status_code == 200
    assert hotspots.json()["items"][0]["building_id"] == seed_data["buildings"]["a"]

    # Users cannot access super admin analytics
    assert (
        client.get("/api/v1/analytics/overview", headers=bearer(tokens["user"])).status_code
        == 403
    )


def test_date_filters_exclude_out_of_range_data(
    client, seed_data, tokens, make_complaint
):
    make_complaint()
    today = datetime.now(timezone.utc).date()
    tomorrow = (today + timedelta(days=1)).isoformat()

    filtered = client.get(
        f"/api/v1/analytics/overview?date_from={tomorrow}",
        headers=bearer(tokens["admin"]),
    )
    assert filtered.status_code == 200
    assert filtered.json()["total"] == 0

    invalid_range = client.get(
        "/api/v1/analytics/overview?date_from=2026-05-10&date_to=2026-05-01",
        headers=bearer(tokens["admin"]),
    )
    assert invalid_range.status_code == 422
    assert invalid_range.json()["error"]["code"] == "invalid_date_range"


def test_csv_export_authorization_and_filters(client, seed_data, tokens, make_complaint):
    made = make_complaint()
    reference = made.json()["reference"]

    forbidden = client.get(
        "/api/v1/reports/complaints.csv", headers=bearer(tokens["user"])
    )
    assert forbidden.status_code == 403

    exported = client.get(
        "/api/v1/reports/complaints.csv?status=submitted",
        headers=bearer(tokens["admin"]),
    )
    assert exported.status_code == 200
    assert "text/csv" in exported.headers["content-type"]
    assert "attachment;" in exported.headers["content-disposition"]
    text = exported.content.decode("utf-8-sig")
    assert "reference,title,status" in text
    assert reference in text

    empty = client.get(
        "/api/v1/reports/complaints.csv?status=resolved",
        headers=bearer(tokens["admin"]),
    )
    assert empty.status_code == 200
    assert reference not in empty.content.decode("utf-8-sig")
