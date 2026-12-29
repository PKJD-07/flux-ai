from datetime import datetime, timezone, date
from decimal import Decimal
from typing import Optional
from sqlalchemy import select, update, func, or_, and_
from sqlalchemy.orm import selectinload
from app.models.category import Category
from app.models.transaction import Transaction
from app.services.categories import get_active_category
from app.services import recurring
from app.services.wealth import get_own_account
from app.services.receipts import get_receipts_for_transaction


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
        q: Optional[str] = None,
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
        self.q = q


# Ties are broken the same way every time, so paging never repeats or skips a row
_SORTS = {
    "date": (Transaction.date.desc(),),
    "date_asc": (Transaction.date.asc(),),
    "amount": (Transaction.amount.desc(), Transaction.date.desc()),
    "amount_asc": (Transaction.amount.asc(), Transaction.date.desc()),
    "category": (Transaction.category_id,),
}


async def create_transaction(db, user_id, data: dict) -> Transaction:
    await get_active_category(db, user_id, data["category_id"], data["type"])
    if data.get("account_id"):
        await get_own_account(db, user_id, data["account_id"])
    tx = Transaction(
        user_id=user_id,
        amount=data["amount"],
        type=data["type"],
        category_id=data["category_id"],
        account_id=data.get("account_id"),
        description=data.get("description"),
        date=data["date"],
        payment_method=data.get("payment_method"),
        notes=data.get("notes"),
        is_recurring=data.get("is_recurring", False),
        recurring_frequency=data.get("recurring_frequency"),
    )
    db.add(tx)
    await db.flush()
    if tx.is_recurring and tx.recurring_frequency:
        await recurring.start_series(db, tx)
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


async def delete_transaction_permanently(db, user_id, tx_id) -> None:
    """Remove a transaction that is already in the trash, with its receipts."""
    tx = (await db.execute(select(Transaction).where(
        Transaction.id == tx_id, Transaction.user_id == user_id, Transaction.deleted_at.is_not(None)
    ))).scalar_one_or_none()
    if tx is None:
        from fastapi import HTTPException
        raise HTTPException(status_code=404, detail="Transaction not found in trash")

    # Deleting the first transaction of a series ends it
    files = []
    series = await recurring.find_series(db, user_id, tx)
    if series and series.template_id == tx_id:
        files = await recurring.delete_upcoming(db, series, include_trashed=True)
        await db.delete(series)
    elif series and tx.occurrence_date:
        # A new list, so SQLAlchemy notices the change
        series.skipped_dates = [*series.skipped_dates, tx.occurrence_date]

    receipts = await get_receipts_for_transaction(db, tx_id, user_id)
    for receipt in receipts:
        files.append(receipt.file_path)
        await db.delete(receipt)
    await db.flush()

    # Repeats created from this one stay as ordinary one-off transactions.
    await db.execute(
        update(Transaction)
        .where(Transaction.recurring_parent_id == tx_id, Transaction.user_id == user_id)
        .values(recurring_parent_id=None, recurring_frequency=None, is_recurring=False)
    )
    await db.delete(tx)
    # Commit before touching the files: a failed delete must not leave broken receipts
    await recurring.commit_and_remove_files(db, files)


async def list_transactions(db, user_id, filters: TransactionFilters):
    stmt = select(Transaction).where(Transaction.user_id == user_id)
    if filters.only_deleted:
        stmt = stmt.where(Transaction.deleted_at.is_not(None))
    else:
        stmt = stmt.where(recurring.not_upcoming())
        if not filters.include_deleted:
            stmt = stmt.where(Transaction.deleted_at.is_(None))
    if filters.date_from:
        stmt = stmt.where(Transaction.date >= filters.date_from)
    if filters.date_to:
        stmt = stmt.where(Transaction.date <= filters.date_to)
    if filters.category_id:
        # A parent category includes its subcategories, the same way budgets count them
        stmt = stmt.where(Transaction.category_id.in_(
            select(Category.id).where(
                Category.user_id == user_id,
                or_(Category.id == filters.category_id, Category.parent_category_id == filters.category_id),
            )
        ))
    if filters.q:
        # autoescape: a % or _ typed by the user is ordinary text
        named = select(Category.id).where(
            Category.user_id == user_id, Category.name.icontains(filters.q, autoescape=True)
        )
        # A parent's name also finds its subcategories, like the category filter does
        in_named = select(Category.id).where(
            Category.user_id == user_id,
            or_(Category.id.in_(named), Category.parent_category_id.in_(named)),
        )
        stmt = stmt.where(or_(
            Transaction.description.icontains(filters.q, autoescape=True),
            Transaction.category_id.in_(in_named),
        ))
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

    # Count and totals cover every matching row, not just this page
    matching = stmt.subquery()
    by_type = {
        kind: (count, amount)
        for kind, count, amount in await db.execute(
            select(matching.c.type, func.count(), func.sum(matching.c.amount)).group_by(matching.c.type)
        )
    }
    total = sum(count for count, _ in by_type.values())

    order = _SORTS.get(filters.sort, _SORTS["date"])
    stmt = stmt.order_by(*order, Transaction.created_at.desc(), Transaction.id)
    offset = (filters.page - 1) * filters.page_size
    stmt = stmt.offset(offset).limit(filters.page_size)
    result = await db.execute(stmt)
    rows = result.scalars().all()
    return {
        "total": total, "page": filters.page, "page_size": filters.page_size, "rows": rows,
        "income_total": by_type.get("income", (0, Decimal("0")))[1],
        "expense_total": by_type.get("expense", (0, Decimal("0")))[1],
    }