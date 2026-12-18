from __future__ import annotations

from conftest import advance, assign_work, bearer


def test_work_assignment_validation_and_permissions(
    client, seed_data, tokens, make_complaint
):
    complaint = make_complaint().json()

    # Users cannot record work assignments
    user_attempt = assign_work(client, tokens, complaint["id"], "Team A", role="user")
    assert user_attempt.status_code == 403

    # Super admins cannot record work assignments (FM-only flow)
    superadmin_attempt = assign_work(
        client, tokens, complaint["id"], "Team A", role="admin"
    )
    assert superadmin_attempt.status_code == 403

    # FM of another department cannot assign work
    wrong_department = assign_work(
        client, tokens, complaint["id"], "Team A", role="fm2"
    )
    assert wrong_department.status_code == 403

    # Users cannot change status
    user_status = advance(client, tokens, complaint["id"], "in_progress", role="user")
    assert user_status.status_code == 403

    # Stale version is rejected
    stale = assign_work(
        client, tokens, complaint["id"], "Blessing Cleaners", version=99
    )
    assert stale.status_code == 409
    assert stale.json()["error"]["code"] == "version_conflict"

    # Successful assignment moves the complaint to in progress
    assigned = assign_work(
        client,
        tokens,
        complaint["id"],
        "Blessing Cleaners",
        notes="Access via Loading Gate B; supervisor keyed in at 2pm.",
    )
    assert assigned.status_code == 200, assigned.text
    body = assigned.json()
    assert body["status"] == "in_progress"
    assert body["assigned_to"] == "Blessing Cleaners"
    assert body["work_assignment_notes"].startswith("Access via")
    assert body["department"]["id"] == seed_data["departments"]["hsk"]

    # Blank staff name is rejected
    invalid = client.patch(
        f"/api/v1/complaints/{complaint['id']}/work-assignment",
        json={"assigned_to": "   "},
        headers=bearer(tokens["fm"]),
    )
    assert invalid.status_code == 422

    # Assignment can be updated while work is in progress
    user = client.get(f"/api/v1/complaints/{complaint['id']}", headers=bearer(tokens["user"])).json()
    updated = assign_work(
        client,
        tokens,
        complaint["id"],
        "Evening Shift Crew",
        version=user["version"],
    )
    assert updated.status_code == 200, updated.text
    assert updated.json()["assigned_to"] == "Evening Shift Crew"
    assert updated.json()["status"] == "in_progress"

    history = client.get(
        f"/api/v1/complaints/{complaint['id']}/history",
        headers=bearer(tokens["fm"]),
    ).json()
    assigned_events = [item for item in history if item["event_type"] == "work_assigned"]
    assert len(assigned_events) == 2
    assert assigned_events[0]["event_metadata"]["assigned_to"] == "Blessing Cleaners"
    assert assigned_events[-1]["event_metadata"]["assigned_to"] == "Evening Shift Crew"


def test_valid_and_invalid_status_transitions(client, seed_data, tokens, make_complaint):
    complaint = make_complaint().json()

    # submitted -> in_progress is not allowed via the status endpoint
    direct_start = advance(client, tokens, complaint["id"], "in_progress")
    assert direct_start.status_code == 409
    assert direct_start.json()["error"]["code"] == "invalid_transition"

    # submitted -> resolved is not allowed
    direct_resolve = advance(client, tokens, complaint["id"], "resolved")
    assert direct_resolve.status_code == 409

    # FM of another department gets a 404 (no access)
    other_fm = advance(
        client, tokens, complaint["id"], "under_review", role="fm2"
    )
    assert other_fm.status_code == 404

    # FM can move submitted -> under_review
    review = advance(client, tokens, complaint["id"], "under_review")
    assert review.status_code == 200, review.text
    assert review.json()["status"] == "under_review"

    # under_review -> rejected works with a note
    rejected_current = client.get(
        f"/api/v1/complaints/{complaint['id']}", headers=bearer(tokens["fm"])
    ).json()
    rejected = advance(
        client,
        tokens,
        complaint["id"],
        "rejected",
        note="Duplicate of an existing cleanup request.",
        version=rejected_current["version"],
    )
    assert rejected.status_code == 200, rejected.text
    assert rejected.json()["status"] == "rejected"
    assert rejected.json()["version"] == rejected_current["version"] + 1

    # A rejected complaint cannot be moved or assigned
    blocked = advance(client, tokens, complaint["id"], "under_review")
    assert blocked.status_code == 409
    blocked_assignment = assign_work(
        client,
        tokens,
        complaint["id"],
        "Team A",
        version=rejected_current["version"] + 1,
    )
    assert blocked_assignment.status_code == 409


def test_full_resolution_workflow(client, seed_data, tokens, make_complaint):
    complaint = make_complaint().json()

    # FM records a work assignment that moves submitted -> in_progress
    assigned = assign_work(client, tokens, complaint["id"], "Day Shift Crew")
    assert assigned.status_code == 200, assigned.text
    version = assigned.json()["version"]

    # rejected is not allowed from in_progress
    invalid_reject = advance(
        client, tokens, complaint["id"], "rejected", version=version
    )
    assert invalid_reject.status_code == 409

    # FM of another department cannot see the complaint at all
    other_fm = client.get(
        f"/api/v1/complaints/{complaint['id']}", headers=bearer(tokens["fm2"])
    )
    assert other_fm.status_code == 404

    # Missing resolution note is rejected
    missing_note = advance(
        client, tokens, complaint["id"], "resolved", version=version
    )
    assert missing_note.status_code == 422
    assert missing_note.json()["error"]["code"] == "resolution_note_required"

    # Stale version is rejected
    stale_note = advance(
        client,
        tokens,
        complaint["id"],
        "resolved",
        version=version - 1,
        resolution_note="Cleaned.",
    )
    assert stale_note.status_code == 409
    assert stale_note.json()["error"]["code"] == "version_conflict"

    resolved = advance(
        client,
        tokens,
        complaint["id"],
        "resolved",
        version=version,
        resolution_note="Area cleaned, bin emptied and liner replaced.",
    )
    assert resolved.status_code == 200, resolved.text
    body = resolved.json()
    assert body["status"] == "resolved"
    assert body["resolved_at"] is not None
    assert body["resolution_note"].startswith("Area cleaned")

    # Resolved complaints cannot be reopened
    again = advance(client, tokens, complaint["id"], "in_progress", note="reopen")
    assert again.status_code == 409

    # Super admin can also resolve and transition statuses
    second = make_complaint().json()
    super_review = advance(
        client, tokens, second["id"], "under_review", role="admin"
    )
    assert super_review.status_code == 200, super_review.text

    history = client.get(
        f"/api/v1/complaints/{complaint['id']}/history",
        headers=bearer(tokens["user"]),
    ).json()
    event_types = [item["event_type"] for item in history]
    assert event_types.count("work_assigned") == 1
    assert "resolved" in event_types
    resolved_event = next(item for item in history if item["event_type"] == "resolved")
    assert resolved_event["new_status"] == "resolved"
    assert resolved_event["note"]
    assert resolved_event["actor_name"] == "Facility Manager"


def test_super_admin_manages_facility_managers(client, seed_data, tokens):
    # Non-super-admins cannot access admin resources
    forbidden = client.get(
        "/api/v1/admin/facility-managers", headers=bearer(tokens["fm"])
    )
    assert forbidden.status_code == 403

    forbidden_create = client.post(
        "/api/v1/admin/categories",
        json={"name": "Illegal Category", "is_active": True},
        headers=bearer(tokens["fm"]),
    )
    assert forbidden_create.status_code == 403

    created = client.post(
        "/api/v1/admin/facility-managers",
        json={
            "full_name": "Alex Alternate",
            "email": "alex.manager@campus.edu",
            "password": "ManagerPass123",
            "department_id": seed_data["departments"]["hsk"],
            "is_active": True,
        },
        headers=bearer(tokens["admin"]),
    )
    assert created.status_code == 201, created.text
    body = created.json()
    assert body["role"] == "facility_manager"
    assert body["department_name"] == "Housekeeping & Sanitation"

    duplicate = client.post(
        "/api/v1/admin/facility-managers",
        json={
            "full_name": "Alex Duplicate",
            "email": "alex.manager@campus.edu",
            "password": "ManagerPass123",
            "department_id": seed_data["departments"]["hsk"],
        },
        headers=bearer(tokens["admin"]),
    )
    assert duplicate.status_code == 409

    listed = client.get(
        "/api/v1/admin/facility-managers", headers=bearer(tokens["admin"])
    )
    assert listed.status_code == 200
    listed_items = listed.json()
    assert len(listed_items) == 4  # 3 seeded (incl. inactive) + 1 created above
    assert {item["email"] for item in listed_items} >= {"alex.manager@campus.edu"}

    updated = client.patch(
        f"/api/v1/admin/facility-managers/{body['id']}",
        json={"department_id": seed_data["departments"]["caf"], "is_active": False},
        headers=bearer(tokens["admin"]),
    )
    assert updated.status_code == 200, updated.text
    assert updated.json()["department_id"] == seed_data["departments"]["caf"]
    assert updated.json()["is_active"] is False


def route(client, tokens, complaint_id, department_id, *, version=None, note=None, role="admin"):
    body = {"department_id": department_id}
    if version is not None:
        body["expected_version"] = version
    if note is not None:
        body["note"] = note
    return client.patch(
        f"/api/v1/complaints/{complaint_id}/department",
        json=body,
        headers=bearer(tokens[role]),
    )


def test_unrouted_complaint_reaches_fm_after_manual_routing(
    client, seed_data, tokens, make_complaint
):
    # "Other" at a custom location matches no rule, default or area mapping
    complaint = make_complaint(
        category_id=seed_data["categories"]["other"],
        building_id=seed_data["buildings"]["custom"],
        campus_area_id=None,
        floor_id=None,
        custom_location="Behind the parking shed",
    ).json()
    assert complaint["department"] is None

    fm_list = client.get("/api/v1/complaints", headers=bearer(tokens["fm"]))
    assert fm_list.json()["total"] == 0

    # Only super admins can route
    assert route(client, tokens, complaint["id"], seed_data["departments"]["hsk"], role="fm").status_code == 403
    assert route(client, tokens, complaint["id"], seed_data["departments"]["hsk"], role="user").status_code == 403

    # Unknown department and stale version are rejected
    assert route(client, tokens, complaint["id"], 999999).status_code == 422
    stale = route(client, tokens, complaint["id"], seed_data["departments"]["hsk"], version=99)
    assert stale.status_code == 409
    assert stale.json()["error"]["code"] == "version_conflict"

    routed = route(
        client,
        tokens,
        complaint["id"],
        seed_data["departments"]["hsk"],
        version=complaint["version"],
        note="Parking shed is cleaned by housekeeping.",
    )
    assert routed.status_code == 200, routed.text
    assert routed.json()["department"]["id"] == seed_data["departments"]["hsk"]
    assert routed.json()["version"] == complaint["version"] + 1

    # Routing to the same department again is a no-op error
    again = route(client, tokens, complaint["id"], seed_data["departments"]["hsk"])
    assert again.status_code == 409
    assert again.json()["error"]["code"] == "no_change"

    fm_list = client.get("/api/v1/complaints", headers=bearer(tokens["fm"]))
    assert [item["id"] for item in fm_list.json()["items"]] == [complaint["id"]]

    history = client.get(
        f"/api/v1/complaints/{complaint['id']}/history", headers=bearer(tokens["admin"])
    ).json()
    routed_events = [entry for entry in history if entry["event_type"] == "manually_routed"]
    assert len(routed_events) == 1
    assert routed_events[0]["event_metadata"]["previous_department_id"] is None
    assert routed_events[0]["note"] == "Parking shed is cleaned by housekeeping."


def test_closed_complaints_cannot_be_rerouted(client, seed_data, tokens, make_complaint):
    complaint = make_complaint().json()
    rejected = advance(client, tokens, complaint["id"], "rejected", note="Duplicate report.")
    assert rejected.status_code == 200, rejected.text

    attempt = route(client, tokens, complaint["id"], seed_data["departments"]["caf"])
    assert attempt.status_code == 409
    assert attempt.json()["error"]["code"] == "invalid_transition"
