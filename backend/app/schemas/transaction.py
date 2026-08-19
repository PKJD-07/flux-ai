# This file uses Python 3.11+ syntax for union types (X | Y)
# Requires Python 3.11 or from __future__ import annotations

from decimal import Decimal
from datetime import date, datetime
from pydantic import BaseModel, ConfigDict, Field
from typing import Optional


class TransactionCreate(BaseModel):
    amount: Decimal = Field(gt=0)
    type: str = Field(pattern="^(income|expense)$")
    category_id: str
    description: str | None = None
    date: date
    payment_method: str | None = None
    notes: str | None = None
    is_recurring: bool = False
    recurring_frequency: str | None = Field(default=None, pattern="^(weekly|monthly|quarterly|yearly)$")


class TransactionUpdate(BaseModel):
    amount: Optional[Decimal] = Field(default=None, gt=0)
    type: Optional[str] = Field(default=None, pattern="^(income|expense)$")
    category_id: Optional[str] = None
    description: Optional[str] = None
    date: Optional[date] = None
    payment_method: Optional[str] = None
    notes: Optional[str] = None
    is_recurring: Optional[bool] = None
    recurring_frequency: Optional[str] = Field(default=None, pattern="^(weekly|monthly|quarterly|yearly)$")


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