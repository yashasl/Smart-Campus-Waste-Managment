"""Remove automatic routing rules; departments now come from the assigned Facility Manager

Revision ID: 4c8f2a6d9e1b
Revises: 3b7e9d1f4a2c
Create Date: 2026-12-20 11:00:00.000000

"""
from __future__ import annotations

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

# revision identifiers, used by Alembic.
revision: str = "4c8f2a6d9e1b"
down_revision: Union[str, None] = "3b7e9d1f4a2c"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    # Departments on unassigned complaints were filled in by automatic routing.
    # They now wait in the Super Admin's queue until a manager is assigned.
    op.execute("UPDATE complaints SET department_id = NULL WHERE assigned_manager_id IS NULL")

    op.drop_index(op.f("ix_category_department_rules_department_id"), table_name="category_department_rules")
    op.drop_index(op.f("ix_category_department_rules_category_id"), table_name="category_department_rules")
    op.drop_table("category_department_rules")


def downgrade() -> None:
    op.create_table(
        "category_department_rules",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("category_id", sa.Integer(), nullable=False),
        sa.Column("department_id", sa.Integer(), nullable=False),
        sa.Column("priority", sa.Integer(), server_default="100", nullable=False),
        sa.Column("is_active", sa.Boolean(), server_default="true", nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.ForeignKeyConstraint(
            ["category_id"],
            ["complaint_categories.id"],
            name=op.f("fk_category_department_rules_category_id_complaint_categories"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["department_id"],
            ["departments.id"],
            name=op.f("fk_category_department_rules_department_id_departments"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_category_department_rules")),
        sa.UniqueConstraint("category_id", "department_id", name="uq_category_department_rule"),
    )
    op.create_index(
        op.f("ix_category_department_rules_category_id"), "category_department_rules", ["category_id"], unique=False
    )
    op.create_index(
        op.f("ix_category_department_rules_department_id"), "category_department_rules", ["department_id"], unique=False
    )
