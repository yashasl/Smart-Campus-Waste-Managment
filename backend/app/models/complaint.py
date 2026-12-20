from __future__ import annotations

from typing import TYPE_CHECKING, Any

from sqlalchemy import (
    BigInteger,
    DateTime,
    Enum as SAEnum,
    ForeignKey,
    Index,
    Integer,
    String,
    Text,
    func,
)
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base, utcnow
from app.models.enums import ComplaintStatus, Priority
from app.models import enums as _enums  # noqa: F401

if TYPE_CHECKING:
    from app.models.building import Building, CampusArea, Floor
    from app.models.category import ComplaintCategory
    from app.models.department import Department
    from app.models.user import User


class Complaint(Base):
    __tablename__ = "complaints"
    __table_args__ = (
        Index("ix_complaints_status_created", "status", "created_at"),
        Index("ix_complaints_department_status", "department_id", "status"),
        Index("ix_complaints_building_room", "building_id", "room_area"),
        Index("ix_complaints_category_created", "category_id", "created_at"),
        Index("ix_complaints_priority_status", "priority", "status"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    reference: Mapped[str] = mapped_column(String(32), unique=True, nullable=False, index=True)
    reporter_id: Mapped[int] = mapped_column(
        ForeignKey("users.id", ondelete="RESTRICT"), nullable=False, index=True
    )
    title: Mapped[str] = mapped_column(String(160), nullable=False)
    description: Mapped[str] = mapped_column(Text, nullable=False)
    category_id: Mapped[int] = mapped_column(
        ForeignKey("complaint_categories.id", ondelete="RESTRICT"), nullable=False, index=True
    )
    priority: Mapped[Priority] = mapped_column(
        SAEnum(Priority, native_enum=False, length=20, create_constraint=True, name="priority_enum_complaint"),
        nullable=False,
        index=True,
    )
    status: Mapped[ComplaintStatus] = mapped_column(
        SAEnum(
            ComplaintStatus,
            native_enum=False,
            length=20,
            create_constraint=True,
            name="status_enum_complaint",
        ),
        default=ComplaintStatus.submitted,
        server_default="submitted",
        nullable=False,
        index=True,
    )

    building_id: Mapped[int] = mapped_column(
        ForeignKey("buildings.id", ondelete="RESTRICT"), nullable=False, index=True
    )
    campus_area_id: Mapped[int | None] = mapped_column(
        ForeignKey("campus_areas.id", ondelete="SET NULL"), nullable=True, index=True
    )
    floor_id: Mapped[int | None] = mapped_column(
        ForeignKey("floors.id", ondelete="SET NULL"), nullable=True, index=True
    )
    room_area: Mapped[str] = mapped_column(String(160), nullable=False)
    custom_location: Mapped[str | None] = mapped_column(String(200))
    nearby_landmark: Mapped[str | None] = mapped_column(String(200))

    department_id: Mapped[int | None] = mapped_column(
        ForeignKey("departments.id", ondelete="SET NULL"), nullable=True, index=True
    )

    # Super Admin manually assigns each complaint to one Facility Manager
    assigned_manager_id: Mapped[int | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"), nullable=True, index=True
    )

    # Facility Manager records cleaning staff/team name as plain text (offline coordination)
    assigned_to: Mapped[str | None] = mapped_column(String(200), nullable=True, index=True)
    work_assignment_notes: Mapped[str | None] = mapped_column(Text)

    resolution_note: Mapped[str | None] = mapped_column(Text)
    resolved_at: Mapped[object | None] = mapped_column(DateTime(timezone=True), nullable=True)
    version: Mapped[int] = mapped_column(Integer, default=1, server_default="1", nullable=False)

    created_at: Mapped[object] = mapped_column(
        DateTime(timezone=True), default=utcnow, server_default=func.now(), nullable=False, index=True
    )
    updated_at: Mapped[object] = mapped_column(
        DateTime(timezone=True),
        default=utcnow,
        onupdate=utcnow,
        server_default=func.now(),
        nullable=False,
    )

    reporter: Mapped["User"] = relationship(
        "User", back_populates="complaints", foreign_keys=[reporter_id], lazy="joined"
    )
    category: Mapped["ComplaintCategory"] = relationship("ComplaintCategory", lazy="joined")
    building: Mapped["Building"] = relationship("Building", lazy="joined")
    campus_area: Mapped["CampusArea | None"] = relationship("CampusArea", lazy="joined")
    floor: Mapped["Floor | None"] = relationship("Floor", lazy="joined")
    department: Mapped["Department | None"] = relationship("Department", lazy="joined")
    assigned_manager: Mapped["User | None"] = relationship(
        "User", foreign_keys=[assigned_manager_id], lazy="joined"
    )

    attachments: Mapped[list["ComplaintAttachment"]] = relationship(
        "ComplaintAttachment", back_populates="complaint", cascade="all, delete-orphan", lazy="select"
    )
    history: Mapped[list["ComplaintHistory"]] = relationship(
        "ComplaintHistory",
        back_populates="complaint",
        cascade="all, delete-orphan",
        order_by="ComplaintHistory.created_at",
        lazy="select",
    )


class ComplaintAttachment(Base):
    __tablename__ = "complaint_attachments"

    id: Mapped[int] = mapped_column(primary_key=True)
    complaint_id: Mapped[int] = mapped_column(
        ForeignKey("complaints.id", ondelete="CASCADE"), nullable=False, index=True
    )
    storage_key: Mapped[str] = mapped_column(String(255), unique=True, nullable=False)
    original_filename: Mapped[str] = mapped_column(String(255), nullable=False)
    content_type: Mapped[str] = mapped_column(String(100), nullable=False)
    size_bytes: Mapped[int] = mapped_column(BigInteger, nullable=False)
    uploaded_by: Mapped[int | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    created_at: Mapped[object] = mapped_column(
        DateTime(timezone=True), default=utcnow, server_default=func.now(), nullable=False
    )

    complaint: Mapped[Complaint] = relationship("Complaint", back_populates="attachments")


class ComplaintHistory(Base):
    __tablename__ = "complaint_history"

    id: Mapped[int] = mapped_column(primary_key=True)
    complaint_id: Mapped[int] = mapped_column(
        ForeignKey("complaints.id", ondelete="CASCADE"), nullable=False, index=True
    )
    actor_id: Mapped[int | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"), nullable=True, index=True
    )
    event_type: Mapped[str] = mapped_column(String(40), nullable=False)
    old_status: Mapped[str | None] = mapped_column(String(20))
    new_status: Mapped[str | None] = mapped_column(String(20))
    note: Mapped[str | None] = mapped_column(Text)
    event_metadata: Mapped[dict[str, Any] | None] = mapped_column(JSONB)
    created_at: Mapped[object] = mapped_column(
        DateTime(timezone=True), default=utcnow, server_default=func.now(), nullable=False, index=True
    )

    complaint: Mapped[Complaint] = relationship("Complaint", back_populates="history")
    actor: Mapped["User | None"] = relationship("User", foreign_keys=[actor_id], lazy="joined")


class ReferenceCounter(Base):
    __tablename__ = "reference_counters"

    year: Mapped[int] = mapped_column(Integer, primary_key=True)
    last_value: Mapped[int] = mapped_column(Integer, nullable=False, default=0, server_default="0")
