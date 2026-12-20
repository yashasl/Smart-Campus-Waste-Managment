"""Add assigned Facility Manager to complaints for manual assignment by the Super Admin

Revision ID: 3b7e9d1f4a2c
Revises: 2a3b4c5d6e7f
Create Date: 2026-12-20 10:00:00.000000

"""
from __future__ import annotations

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

# revision identifiers, used by Alembic.
revision: str = "3b7e9d1f4a2c"
down_revision: Union[str, None] = "2a3b4c5d6e7f"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column("complaints", sa.Column("assigned_manager_id", sa.Integer(), nullable=True))
    op.create_foreign_key(
        op.f("fk_complaints_assigned_manager_id_users"),
        "complaints",
        "users",
        ["assigned_manager_id"],
        ["id"],
        ondelete="SET NULL",
    )
    op.create_index(
        op.f("ix_complaints_assigned_manager_id"), "complaints", ["assigned_manager_id"], unique=False
    )


def downgrade() -> None:
    op.drop_index(op.f("ix_complaints_assigned_manager_id"), table_name="complaints")
    op.drop_constraint(op.f("fk_complaints_assigned_manager_id_users"), "complaints", type_="foreignkey")
    op.drop_column("complaints", "assigned_manager_id")
