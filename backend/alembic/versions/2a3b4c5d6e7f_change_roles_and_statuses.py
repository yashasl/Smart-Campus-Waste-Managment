"""Change roles to User/Facility Manager/Super Admin, update complaint statuses, remove assigned_staff_id

Revision ID: 2a3b4c5d6e7f
Revises: 6c671b276ca0
Create Date: 2026-10-29 21:00:00.000000

"""
from __future__ import annotations

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

# revision identifiers, used by Alembic.
revision: str = "2a3b4c5d6e7f"
down_revision: Union[str, None] = "6c671b276ca0"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    # 1. Update existing role values in users table
    op.execute("UPDATE users SET role = 'user' WHERE role = 'student'")
    op.execute("UPDATE users SET role = 'facility_manager' WHERE role = 'staff'")
    op.execute("UPDATE users SET role = 'super_admin' WHERE role = 'admin'")

    # 2. Update existing complaint statuses
    op.execute("UPDATE complaints SET status = 'submitted' WHERE status = 'pending'")
    op.execute("UPDATE complaints SET status = 'under_review' WHERE status = 'assigned'")

    # 3. Update complaint history event types
    op.execute("UPDATE complaint_history SET event_type = 'submitted' WHERE event_type = 'created'")
    op.execute("UPDATE complaint_history SET event_type = 'work_assigned' WHERE event_type = 'assigned'")

    # 4. Drop assigned_staff_id column and its index from complaints
    op.drop_index("ix_complaints_assigned_status", table_name="complaints")
    op.drop_column("complaints", "assigned_staff_id")

    # 5. Add new columns to complaints
    op.add_column(
        "complaints",
        sa.Column("assigned_to", sa.String(length=200), nullable=True),
    )
    op.add_column(
        "complaints",
        sa.Column("work_assignment_notes", sa.Text(), nullable=True),
    )
    op.create_index("ix_complaints_assigned_to", "complaints", ["assigned_to"])

    # 6. Recreate check constraints for the new role and status value sets
    op.execute("ALTER TABLE users DROP CONSTRAINT IF EXISTS ck_users_role_enum")
    op.execute(
        "ALTER TABLE users ADD CONSTRAINT ck_users_role_enum "
        "CHECK (role IN ('user', 'facility_manager', 'super_admin'))"
    )
    op.execute(
        "ALTER TABLE complaints DROP CONSTRAINT IF EXISTS ck_complaints_status_enum_complaint"
    )
    op.execute(
        "ALTER TABLE complaints ADD CONSTRAINT ck_complaints_status_enum_complaint "
        "CHECK (status IN ('submitted', 'under_review', 'in_progress', 'resolved', 'rejected'))"
    )
    op.alter_column("complaints", "status", server_default="submitted")

    # 7. Drop old assignee columns from complaint_history
    op.drop_column("complaint_history", "new_assignee_id")
    op.drop_column("complaint_history", "old_assignee_id")


def downgrade() -> None:
    # Reverse: add back old columns
    op.add_column(
        "complaint_history",
        sa.Column("old_assignee_id", sa.Integer(), nullable=True),
    )
    op.add_column(
        "complaint_history",
        sa.Column("new_assignee_id", sa.Integer(), nullable=True),
    )

    op.drop_column("complaints", "work_assignment_notes")
    op.drop_index("ix_complaints_assigned_to", table_name="complaints")
    op.drop_column("complaints", "assigned_to")
    op.alter_column("complaints", "status", server_default="pending")
    op.execute(
        "ALTER TABLE complaints DROP CONSTRAINT IF EXISTS ck_complaints_status_enum_complaint"
    )
    op.execute(
        "ALTER TABLE complaints ADD CONSTRAINT ck_complaints_status_enum_complaint "
        "CHECK (status IN ('pending', 'assigned', 'in_progress', 'resolved'))"
    )
    op.execute("ALTER TABLE users DROP CONSTRAINT IF EXISTS ck_users_role_enum")
    op.execute(
        "ALTER TABLE users ADD CONSTRAINT ck_users_role_enum "
        "CHECK (role IN ('student', 'staff', 'admin'))"
    )

    op.add_column(
        "complaints",
        sa.Column("assigned_staff_id", sa.Integer(), nullable=True),
    )
    op.create_index("ix_complaints_assigned_status", "complaints", ["assigned_staff_id", "status"])

    # Reverse data changes
    op.execute("UPDATE complaint_history SET event_type = 'assigned' WHERE event_type = 'work_assigned'")
    op.execute("UPDATE complaint_history SET event_type = 'created' WHERE event_type = 'submitted'")
    op.execute("UPDATE complaints SET status = 'assigned' WHERE status = 'under_review'")
    op.execute("UPDATE complaints SET status = 'pending' WHERE status = 'submitted'")
    op.execute("UPDATE users SET role = 'admin' WHERE role = 'super_admin'")
    op.execute("UPDATE users SET role = 'staff' WHERE role = 'facility_manager'")
    op.execute("UPDATE users SET role = 'student' WHERE role = 'user'")
