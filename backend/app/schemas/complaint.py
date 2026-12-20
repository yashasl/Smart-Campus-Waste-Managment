from __future__ import annotations

from datetime import datetime
from typing import Any

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

from app.models.enums import ComplaintStatus, Priority


class ComplaintCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    title: str = Field(min_length=5, max_length=160)
    description: str = Field(min_length=10, max_length=5000)
    category_id: int
    priority: Priority
    building_id: int
    campus_area_id: int | None = None
    floor_id: int | None = None
    room_area: str = Field(min_length=1, max_length=160)
    custom_location: str | None = Field(default=None, max_length=200)
    nearby_landmark: str | None = Field(default=None, max_length=200)

    @model_validator(mode="after")
    def clean_text(self) -> "ComplaintCreate":
        self.title = " ".join(self.title.split())
        self.room_area = " ".join(self.room_area.split())
        if self.custom_location is not None:
            self.custom_location = self.custom_location.strip() or None
        if self.nearby_landmark is not None:
            self.nearby_landmark = self.nearby_landmark.strip() or None
        return self


class CategoryRef(BaseModel):
    id: int
    name: str


class DepartmentRef(BaseModel):
    id: int
    name: str
    code: str


class BuildingRef(BaseModel):
    id: int
    name: str
    code: str


class AreaRef(BaseModel):
    id: int
    name: str
    code: str


class FloorRef(BaseModel):
    id: int
    name: str


class ManagerRef(BaseModel):
    id: int
    full_name: str
    department_id: int | None = None
    department_name: str | None = None


class AttachmentOut(BaseModel):
    id: int
    original_filename: str
    content_type: str
    size_bytes: int
    url: str


class ComplaintOut(BaseModel):
    id: int
    reference: str
    title: str
    description: str
    category: CategoryRef
    priority: Priority
    status: ComplaintStatus
    building: BuildingRef
    campus_area: AreaRef | None = None
    floor: FloorRef | None = None
    room_area: str
    custom_location: str | None = None
    nearby_landmark: str | None = None
    department: DepartmentRef | None = None
    assigned_manager: ManagerRef | None = None
    assigned_to: str | None = None
    work_assignment_notes: str | None = None
    reporter_id: int
    reporter_name: str | None = None
    reporter_email: str | None = None
    resolution_note: str | None = None
    resolved_at: datetime | None = None
    created_at: datetime
    updated_at: datetime
    version: int
    attachments: list[AttachmentOut] = []


class ComplaintHistoryOut(BaseModel):
    id: int
    event_type: str
    old_status: str | None = None
    new_status: str | None = None
    actor_name: str | None = None
    actor_role: str | None = None
    note: str | None = None
    event_metadata: dict[str, Any] | None = None
    created_at: datetime


class WorkAssignmentIn(BaseModel):
    model_config = ConfigDict(extra="forbid")

    assigned_to: str = Field(min_length=1, max_length=200)
    work_assignment_notes: str | None = Field(default=None, max_length=1000)
    expected_version: int | None = None

    @field_validator("assigned_to", mode="before")
    @classmethod
    def strip_assigned_to(cls, value: object) -> object:
        return value.strip() if isinstance(value, str) else value


class ManagerAssignmentIn(BaseModel):
    model_config = ConfigDict(extra="forbid")

    facility_manager_id: int
    note: str | None = Field(default=None, max_length=1000)
    expected_version: int | None = None


class StatusUpdateIn(BaseModel):
    model_config = ConfigDict(extra="forbid")

    status: ComplaintStatus
    note: str | None = Field(default=None, max_length=2000)
    resolution_note: str | None = Field(default=None, max_length=2000)
    expected_version: int | None = None


class ComplaintFilterParams(BaseModel):
    page: int = 1
    page_size: int = 10
