from decimal import Decimal
from datetime import date
from pydantic import BaseModel, ConfigDict


class TransactionCreate(BaseModel):
    amount: Decimal
    type: str  # 'income' | 'expense'
    category_id: str
    description: str | None = None
    date: date
    payment_method: str | None = None
    notes: str | None = None
    is_recurring: bool = False
    recurring_frequency: str | None = None


class TransactionUpdate(BaseModel):
    amount: Decimal | None = None
    type: str | None = None
    category_id: str | None = None
    description: str | None = None
    date: date | None = None
    payment_method: str | None = None
    notes: str | None = None
    is_recurring: bool | None = None
    recurring_frequency: str | None = None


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
    deleted_at: str | None = None
    created_at: str
    updated_at: str