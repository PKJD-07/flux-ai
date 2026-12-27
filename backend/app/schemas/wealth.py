import re
from datetime import date
from decimal import Decimal
from typing import Optional

from pydantic import BaseModel, Field, field_validator

from app import dates
from app.schemas.common import UUIDStr

DateType = date
LIMIT = Decimal("1e15")


def _paise(v: Decimal) -> Decimal:
    if v != v.quantize(Decimal("0.01")):
        raise ValueError("use at most 2 decimal places")
    return v


def _year(v: DateType) -> DateType:
    if not 2000 <= v.year <= 2100:
        raise ValueError("the year must be between 2000 and 2100")
    return v


def _past(v: DateType) -> DateType:
    if _year(v) > dates.today_ist():
        raise ValueError("the date cannot be in the future")
    return v


def _text(v: str) -> str:
    v = v.replace("\x00", "").strip()
    if not v:
        raise ValueError("cannot be empty")
    return v


def _no_account_number(v: Optional[str]) -> Optional[str]:
    """A full account or card number must not end up in the name either."""
    if v is None:
        return None
    v = v.replace("\x00", "").strip()
    # 9 or more digits, however they are spaced. "2024-2025" is only 8
    if re.search(r"\d{9,}", re.sub(r"[\s\-./_]", "", v)):
        raise ValueError("leave out account and card numbers")
    return v or None


def _account_name(v: str) -> str:
    return _text(_no_account_number(v) or "")


def _note(v: Optional[str]) -> Optional[str]:
    # The database cannot hold a NUL character
    return v.replace("\x00", "").strip() or None if v else None


def _not_null(v):
    if v is None:
        raise ValueError("cannot be null")
    return v


class AccountCreate(BaseModel):
    name: str = Field(max_length=100)
    bank: Optional[str] = Field(default=None, max_length=100)
    type: str = Field(pattern="^(savings|current|salary|cash|credit)$")
    opening_balance: Decimal = Field(gt=-LIMIT, lt=LIMIT)
    opening_date: DateType
    last4: Optional[str] = Field(default=None, pattern="^[0-9]{4}$")

    check_name = field_validator("name")(_account_name)
    check_bank = field_validator("bank")(_no_account_number)
    check_balance = field_validator("opening_balance")(_paise)
    check_date = field_validator("opening_date")(_past)


class AccountUpdate(BaseModel):
    name: Optional[str] = Field(default=None, max_length=100)
    bank: Optional[str] = Field(default=None, max_length=100)
    type: Optional[str] = Field(default=None, pattern="^(savings|current|salary|cash|credit)$")
    opening_balance: Optional[Decimal] = Field(default=None, gt=-LIMIT, lt=LIMIT)
    opening_date: Optional[DateType] = None
    last4: Optional[str] = Field(default=None, pattern="^[0-9]{4}$")

    reject_null = field_validator("name", "type", "opening_balance", "opening_date", mode="before")(_not_null)
    check_name = field_validator("name")(_account_name)
    check_bank = field_validator("bank")(_no_account_number)
    check_balance = field_validator("opening_balance")(_paise)
    check_date = field_validator("opening_date")(_past)


class TransferCreate(BaseModel):
    from_account_id: UUIDStr
    to_account_id: UUIDStr
    amount: Decimal = Field(gt=0, lt=LIMIT)
    date: DateType
    note: Optional[str] = Field(default=None, max_length=200)

    check_note = field_validator("note")(_note)
    check_amount = field_validator("amount")(_paise)
    check_date = field_validator("date")(_past)


class GoalCreate(BaseModel):
    name: str = Field(max_length=100)
    icon: str = Field(min_length=1, max_length=8)
    target_amount: Decimal = Field(gt=0, lt=LIMIT)
    target_date: DateType
    monthly_contribution: Decimal = Field(ge=0, lt=LIMIT)

    check_name = field_validator("name")(_text)
    check_icon = field_validator("icon")(_text)
    check_money = field_validator("target_amount", "monthly_contribution")(_paise)
    check_date = field_validator("target_date")(_year)


class GoalUpdate(BaseModel):
    name: Optional[str] = Field(default=None, max_length=100)
    icon: Optional[str] = Field(default=None, min_length=1, max_length=8)
    target_amount: Optional[Decimal] = Field(default=None, gt=0, lt=LIMIT)
    target_date: Optional[DateType] = None
    monthly_contribution: Optional[Decimal] = Field(default=None, ge=0, lt=LIMIT)
    # A new saved total. The difference is recorded as a contribution dated today
    saved: Optional[Decimal] = Field(default=None, ge=0, lt=LIMIT)

    reject_null = field_validator(
        "name", "icon", "target_amount", "target_date", "monthly_contribution", "saved", mode="before"
    )(_not_null)
    check_name = field_validator("name")(_text)
    check_icon = field_validator("icon")(_text)
    check_money = field_validator("target_amount", "monthly_contribution", "saved")(_paise)
    check_date = field_validator("target_date")(_year)


class ContributionCreate(BaseModel):
    amount: Decimal = Field(gt=-LIMIT, lt=LIMIT)  # negative is a withdrawal
    date: DateType
    note: Optional[str] = Field(default=None, max_length=200)

    check_note = field_validator("note")(_note)
    check_date = field_validator("date")(_past)

    @field_validator("amount")
    @classmethod
    def not_zero(cls, v):
        if v == 0:
            raise ValueError("cannot be zero")
        return _paise(v)
