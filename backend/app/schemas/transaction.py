# This file uses Python 3.11+ syntax for union types (X | Y)
# Requires Python 3.11 or from __future__ import annotations

from decimal import Decimal
from datetime import date, datetime
from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator
from typing import Optional

from app.schemas.common import UUIDStr

# A field called "date" hides the date type inside a class, so use another name for it
DateType = date


class TransactionCreate(BaseModel):
    amount: Decimal = Field(gt=0)
    type: str = Field(pattern="^(income|expense)$")
    category_id: UUIDStr
    description: str | None = Field(default=None, max_length=500)
    date: DateType
    payment_method: str | None = Field(default=None, max_length=50)
    notes: str | None = Field(default=None, max_length=2000)
    is_recurring: bool = False
    recurring_frequency: str | None = Field(default=None, pattern="^(weekly|monthly|quarterly|yearly)$")

    @model_validator(mode="after")
    def clear_frequency_when_not_recurring(self):
        # The form always sends a frequency; keeping it would turn this into a series
        if not self.is_recurring:
            self.recurring_frequency = None
        elif not self.recurring_frequency:
            raise ValueError("recurring_frequency is required for a recurring transaction")
        return self


class TransactionUpdate(BaseModel):
    amount: Optional[Decimal] = Field(default=None, gt=0)
    type: Optional[str] = Field(default=None, pattern="^(income|expense)$")
    category_id: Optional[UUIDStr] = None
    description: Optional[str] = Field(default=None, max_length=500)
    date: Optional[DateType] = None
    payment_method: Optional[str] = Field(default=None, max_length=50)
    notes: Optional[str] = Field(default=None, max_length=2000)
    is_recurring: Optional[bool] = None
    recurring_frequency: Optional[str] = Field(default=None, pattern="^(weekly|monthly|quarterly|yearly)$")

    # Only runs for fields the client sent, so leaving a field out is still fine
    @field_validator("amount", "type", "category_id", "date", "is_recurring")
    @classmethod
    def reject_null(cls, v):
        if v is None:
            raise ValueError("cannot be null")
        return v

    @model_validator(mode="after")
    def clear_frequency_when_not_recurring(self):
        if self.is_recurring is False:
            self.recurring_frequency = None
        return self


class TransactionOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: str
    amount: Decimal
    type: str
    category_id: str
    description: str | None
    date: date
    payment_method: str | None
    notes: str | None
    is_recurring: bool
    recurring_frequency: str | None
    recurring_parent_id: str | None
    deleted_at: datetime | None = None
    created_at: datetime
    updated_at: datetime


class TransactionPage(BaseModel):
    total: int
    page: int
    page_size: int
    rows: list[TransactionOut]