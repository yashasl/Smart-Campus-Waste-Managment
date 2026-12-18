from __future__ import annotations

from datetime import datetime

from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator

from app.models.enums import Priority, Role
from app.schemas.auth import validate_password_strength


class DepartmentCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: str = Field(min_length=2, max_length=120)
    code: str = Field(min_length=2, max_length=24)
    description: str | None = Field(default=None, max_length=500)
    is_active: bool = True

    @field_validator("name", "code")
    @classmethod
    def strip(cls, value: str) -> str:
        return value.strip()


class DepartmentUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: str | None = Field(default=None, min_length=2, max_length=120)
    code: str | None = Field(default=None, min_length=2, max_length=24)
    description: str | None = Field(default=None, max_length=500)
    is_active: bool | None = None


class DepartmentOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    name: str
    code: str
    description: str | None
    is_active: bool
    created_at: datetime | None = None
    updated_at: datetime | None = None
    open_complaints: int = 0
    total_complaints: int = 0


class BuildingCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: str = Field(min_length=2, max_length=120)
    code: str = Field(min_length=1, max_length=24)
    is_custom: bool = False
    is_active: bool = True


class BuildingUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: str | None = Field(default=None, min_length=2, max_length=120)
    code: str | None = Field(default=None, min_length=1, max_length=24)
    is_custom: bool | None = None
    is_active: bool | None = None


class BuildingOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    name: str
    code: str
    is_custom: bool
    is_active: bool


class AreaCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    building_id: int
    department_id: int | None = None
    name: str = Field(min_length=1, max_length=120)
    code: str = Field(min_length=1, max_length=24)
    is_active: bool = True


class AreaUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    department_id: int | None = None
    name: str | None = Field(default=None, min_length=1, max_length=120)
    code: str | None = Field(default=None, min_length=1, max_length=24)
    is_active: bool | None = None


class AreaOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    building_id: int
    department_id: int | None
    name: str
    code: str
    is_active: bool


class FloorCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    building_id: int
    name: str = Field(min_length=1, max_length=60)
    sort_order: int = 0
    is_active: bool = True


class FloorUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: str | None = Field(default=None, min_length=1, max_length=60)
    sort_order: int | None = None
    is_active: bool | None = None


class FloorOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    building_id: int
    name: str
    sort_order: int
    is_active: bool


class CategoryCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: str = Field(min_length=2, max_length=120)
    description: str | None = Field(default=None, max_length=500)
    default_department_id: int | None = None
    default_priority: Priority | None = None
    is_active: bool = True


class CategoryUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: str | None = Field(default=None, min_length=2, max_length=120)
    description: str | None = Field(default=None, max_length=500)
    default_department_id: int | None = None
    default_priority: Priority | None = None
    is_active: bool | None = None


class CategoryOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    name: str
    description: str | None
    default_department_id: int | None
    default_department_name: str | None = None
    default_priority: Priority | None
    is_active: bool
    complaint_count: int = 0


class RuleCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    category_id: int
    department_id: int
    priority: int = Field(default=100, ge=1, le=1000)
    is_active: bool = True


class RuleUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    priority: int | None = Field(default=None, ge=1, le=1000)
    is_active: bool | None = None


class RuleOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    category_id: int
    category_name: str | None = None
    department_id: int
    department_name: str | None = None
    priority: int
    is_active: bool


class UserUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    full_name: str | None = Field(default=None, min_length=2, max_length=120)
    is_active: bool | None = None


class FacilityManagerCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    full_name: str = Field(min_length=2, max_length=120)
    email: EmailStr
    password: str
    department_id: int
    is_active: bool = True

    @field_validator("password")
    @classmethod
    def strong_password(cls, value: str) -> str:
        return validate_password_strength(value)


class FacilityManagerUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    full_name: str | None = Field(default=None, min_length=2, max_length=120)
    department_id: int | None = None
    is_active: bool | None = None
    password: str | None = None

    @field_validator("password")
    @classmethod
    def strong_password(cls, value: str | None) -> str | None:
        if value is None:
            return value
        return validate_password_strength(value)


class FacilityManagerOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    full_name: str
    email: str
    role: Role
    department_id: int | None
    department_name: str | None = None
    is_active: bool
    created_at: datetime | None = None


class LocationTreeOut(BaseModel):
    buildings: list[BuildingOut]
    areas: list[AreaOut]
    floors: list[FloorOut]
