import uuid
from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field

from app.models.department import DepartmentStatus


class DepartmentCreate(BaseModel):
    name: str = Field(min_length=2, max_length=120)
    description: str | None = Field(default=None, max_length=1000)
    head_name: str | None = Field(default=None, max_length=150)
    status: DepartmentStatus = DepartmentStatus.ACTIVE


class DepartmentUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=2, max_length=120)
    description: str | None = Field(default=None, max_length=1000)
    head_name: str | None = Field(default=None, max_length=150)
    status: DepartmentStatus | None = None


class DepartmentRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    name: str
    description: str | None
    head_name: str | None
    status: DepartmentStatus
    employee_count: int = 0
    created_at: datetime
    updated_at: datetime


class DepartmentListResponse(BaseModel):
    items: list[DepartmentRead]
    total: int
    page: int
    page_size: int
    total_pages: int
