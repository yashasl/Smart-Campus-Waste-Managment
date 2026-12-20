from __future__ import annotations

from conftest import advance, assign_manager, bearer


def test_only_super_admin_can_assign_a_manager(client, seed_data, tokens, make_complaint):
    complaint = make_complaint().json()
    fm_id = seed_data["users"]["fm"]

    assert assign_manager(client, tokens, complaint["id"], fm_id, role="user").status_code == 403
    assert assign_manager(client, tokens, complaint["id"], fm_id, role="fm").status_code == 403

    missing = assign_manager(client, tokens, 9999, fm_id)
    assert missing.status_code == 404


def test_admin_assigns_and_reassigns_a_manager(client, seed_data, tokens, make_complaint):
    complaint = make_complaint().json()
    assert complaint["status"] == "submitted"

    assigned = assign_manager(
        client,
        tokens,
        complaint["id"],
        seed_data["users"]["fm"],
        version=complaint["version"],
        note="Please clear this before the morning lectures.",
    )
    assert assigned.status_code == 200, assigned.text
    body = assigned.json()
    assert body["status"] == "under_review"
    assert body["assigned_manager"]["id"] == seed_data["users"]["fm"]
    assert body["assigned_manager"]["department_name"] == "Housekeeping & Sanitation"
    assert body["department"]["id"] == seed_data["departments"]["hsk"]

    # Assigning the same manager twice is rejected
    again = assign_manager(client, tokens, complaint["id"], seed_data["users"]["fm"])
    assert again.status_code == 409
    assert again.json()["error"]["code"] == "already_assigned"

    # Stale version is rejected
    stale = assign_manager(
        client, tokens, complaint["id"], seed_data["users"]["fm2"], version=body["version"] - 1
    )
    assert stale.status_code == 409
    assert stale.json()["error"]["code"] == "version_conflict"

    # Reassigning moves the complaint to the new manager's department
    reassigned = assign_manager(
        client, tokens, complaint["id"], seed_data["users"]["fm2"], version=body["version"]
    )
    assert reassigned.status_code == 200, reassigned.text
    moved = reassigned.json()
    assert moved["status"] == "under_review"
    assert moved["assigned_manager"]["id"] == seed_data["users"]["fm2"]
    assert moved["department"]["id"] == seed_data["departments"]["caf"]

    history = client.get(
        f"/api/v1/complaints/{complaint['id']}/history", headers=bearer(tokens["admin"])
    ).json()
    events = [item for item in history if item["event_type"] == "manager_assigned"]
    assert len(events) == 2
    assert events[0]["note"] == "Please clear this before the morning lectures."
    assert events[0]["event_metadata"]["facility_manager_name"] == "Fiona Manager"
    assert events[1]["event_metadata"]["previous_facility_manager_id"] == seed_data["users"]["fm"]

    # Reporters see the assignment but not the manager's name
    reporter_history = client.get(
        f"/api/v1/complaints/{complaint['id']}/history", headers=bearer(tokens["user"])
    ).json()
    reporter_events = [item for item in reporter_history if item["event_type"] == "manager_assigned"]
    assert all("facility_manager_name" not in item["event_metadata"] for item in reporter_events)
    reporter_view = client.get(
        f"/api/v1/complaints/{complaint['id']}", headers=bearer(tokens["user"])
    ).json()
    assert reporter_view["assigned_manager"] is None


def test_assignment_rejects_invalid_managers_and_closed_complaints(
    client, seed_data, tokens, make_complaint
):
    complaint = make_complaint().json()

    not_a_manager = assign_manager(client, tokens, complaint["id"], seed_data["users"]["user"])
    assert not_a_manager.status_code == 422
    assert not_a_manager.json()["error"]["code"] == "invalid_facility_manager"

    inactive = assign_manager(client, tokens, complaint["id"], seed_data["users"]["inactive_fm"])
    assert inactive.status_code == 422

    rejected = advance(
        client, tokens, complaint["id"], "rejected", note="Duplicate report.", role="admin"
    )
    assert rejected.status_code == 200, rejected.text

    closed = assign_manager(client, tokens, complaint["id"], seed_data["users"]["fm"])
    assert closed.status_code == 409
    assert closed.json()["error"]["code"] == "invalid_transition"
