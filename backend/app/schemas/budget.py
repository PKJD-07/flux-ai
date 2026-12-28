# This file uses Python 3.11+ syntax for union types (X | Y)
# Requires Python 3.11 or from __future__ import annotations

from decimal import Decimal
from datetime import datetime
from pydantic import BaseModel, ConfigDict, field_validator, Field
from typing import Optional

from app.schemas.common import UUIDStr


class BudgetCreate(BaseModel):
    category_id: UUIDStr
    monthly_limit: Decimal = Field(ge=0)
    month: int
    year: int

    @field_validator("month")
    @classmethod
    def validate_month(cls, v):
        if not 1 <= v <= 12:
            raise ValueError("month must be between 1 and 12")
        return v

    @field_validator("year")
    @classmethod
    def validate_year(cls, v):
        if not 2000 <= v <= 2100:
            raise ValueError("year must be between 2000 and 2100")
        return v


class BudgetUpdate(BaseModel):
    monthly_limit: Optional[Decimal] = Field(default=None, ge=0)


class BudgetOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: str
    user_id: str
    category_id: str
    monthly_limit: Decimal
    month: int
    year: int
    deleted_at: Optional[datetime]
    created_at: datetime
    updated_at: datetime


class BudgetProgress(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: str
    category_id: str
    category_name: str
    monthly_limit: Decimal
    spent: Decimal
    remaining: Decimal
    percent_used: Decimal
    status: str  # on_track | warning | over