from datetime import datetime
from typing import Literal

from pydantic import BaseModel


class DatabaseHealth(BaseModel):
    status: Literal["connected", "disconnected"]
    dialect: str
    latency_ms: float
    detail: str


class HealthResponse(BaseModel):
    service: str
    version: str
    environment: str
    status: Literal["healthy", "degraded"]
    timestamp: datetime
    database: DatabaseHealth


class LivenessResponse(BaseModel):
    status: Literal["alive"]
    service: str
    timestamp: datetime


class ModuleCapability(BaseModel):
    key: str
    name: str
    layer: Literal["backend", "frontend", "desktop-agent", "database"]
    stage: Literal["foundation_ready", "planned_phase_2"]
    description: str


class SystemFoundationResponse(BaseModel):
    service: str
    version: str
    environment: str
    api_prefix: str
    database_dialect: str
    auth_scheme: str
    password_hashing: str
    cors_origins: list[str]
    modules: list[ModuleCapability]
