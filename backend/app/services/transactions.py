from datetime import datetime, timezone, date
from decimal import Decimal
from typing import Optional
from sqlalchemy import select, update, func, or_, and_
from sqlalchemy.orm import selectinload
from app.models.transaction import Transaction
from app.services.categories import get_own_category


def _now() -> datetime:
    return datetime.now(timezone.utc)


class TransactionFilters:
    def __init__(
        self,
        date_from: Optional[date] = None,
        date_to: Optional[date] = None,
        category_id: Optional[str] = None,
        type: Optional[str] = None,
        amount_min: Optional[Decimal] = None,
        amount_max: Optional[Decimal] = None,
        payment_method: Optional[str] = None,
        is_recurring: Optional[bool] = None,
        recurring_only: Optional[bool] = None,
        include_deleted: bool = False,
        sort: str = "date",
        page: int = 1,
        page_size: int = 50,
        only_deleted: bool = False,
    ):
        self.date_from = date_from
        self.date_to = date_to
        self.category_id = category_id
        self.type = type
        self.amount_min = amount_min
        self.amount_max = amount_max
        self.payment_method = payment_method
        self.is_recurring = is_recurring
        self.recurring_only = recurring_only
        self.include_deleted = include_deleted
        self.sort = sort
        self.page = page
        self.page_size = page_size
        self.only_deleted = only_deleted


async def create_transaction(db, user_id, data: dict) -> Transaction:
    await get_own_category(db, user_id, data["category_id"])
    tx = Transaction(
        user_id=user_id,
        amount=data["amount"],
        type=data["type"],
        category_id=data["category_id"],
        description=data.get("description"),
        date=data["date"],
        payment_method=data.get("payment_method"),
        notes=data.get("notes"),
        is_recurring=data.get("is_recurring", False),
        recurring_frequency=data.get("recurring_frequency"),
    )
    db.add(tx)
    await db.flush()
    return tx


async def soft_delete_transaction(db, user_id, tx_id) -> Transaction:
    tx = (await db.execute(select(Transaction).where(Transaction.id == tx_id, Transaction.user_id == user_id))).scalar_one_or_none()
    if tx is None:
        from fastapi import HTTPException
        raise HTTPException(status_code=404, detail="Transaction not found")
    tx.deleted_at = _now()
    await db.flush()
    return tx


async def restore_transaction(db, user_id, tx_id) -> Transaction:
    tx = (await db.execute(select(Transaction).where(Transaction.id == tx_id, Transaction.user_id == user_id))).scalar_one_or_none()
    if tx is None:
        from fastapi import HTTPException
        raise HTTPException(status_code=404, detail="Transaction not found")
    tx.deleted_at = None
    await db.flush()
    await db.refresh(tx)  # flush expires updated_at
    return tx


async def list_transactions(db, user_id, filters: TransactionFilters):
    stmt = select(Transaction).where(Transaction.user_id == user_id)
    if filters.only_deleted:
        stmt = stmt.where(Transaction.deleted_at.is_not(None))
    elif not filters.include_deleted:
        stmt = stmt.where(Transaction.deleted_at.is_(None))
    if filters.date_from:
        stmt = stmt.where(Transaction.date >= filters.date_from)
    if filters.date_to:
        stmt = stmt.where(Transaction.date <= filters.date_to)
    if filters.category_id:
        stmt = stmt.where(Transaction.category_id == filters.category_id)
    if filters.type:
        stmt = stmt.where(Transaction.type == filters.type)
    if filters.amount_min is not None:
        stmt = stmt.where(Transaction.amount >= filters.amount_min)
    if filters.amount_max is not None:
        stmt = stmt.where(Transaction.amount <= filters.amount_max)
    if filters.payment_method:
        stmt = stmt.where(Transaction.payment_method == filters.payment_method)
    if filters.is_recurring is not None:
        stmt = stmt.where(Transaction.is_recurring == filters.is_recurring)
    if filters.recurring_only:
        stmt = stmt.where(Transaction.recurring_parent_id.is_(None), Transaction.recurring_frequency.isnot(None))

    if filters.sort == "amount":
        stmt = stmt.order_by(Transaction.amount.desc())
    elif filters.sort == "category":
        stmt = stmt.order_by(Transaction.category_id)
    else:  # date
        stmt = stmt.order_by(Transaction.date.desc())

    total = await db.scalar(select(func.count()).select_from(stmt.subquery()))
    offset = (filters.page - 1) * filters.page_size
    stmt = stmt.offset(offset).limit(filters.page_size)
    result = await db.execute(stmt)
    rows = result.scalars().all()
    return {"total": total, "page": filters.page, "page_size": filters.page_size, "rows": rows}