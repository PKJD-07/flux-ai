import csv
import io
from datetime import date
from decimal import Decimal
from typing import Optional
from sqlalchemy import select, func
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.models.transaction import Transaction
from app.models.category import Category
from app.services.transactions import TransactionFilters
from app.services.recurring import not_upcoming

# A spreadsheet runs a cell that starts with one of these as a formula
FORMULA_STARTS = ("=", "+", "-", "@", "\t", "\r")


def defuse(text: str) -> str:
    return "'" + text if text.startswith(FORMULA_STARTS) else text


def undo_defuse(text: str) -> str:
    """For importing a file this app exported."""
    return text[1:] if text.startswith("'") and text[1:].startswith(FORMULA_STARTS) else text


async def export_transactions_csv(
    db: AsyncSession,
    user_id: str,
    filters: TransactionFilters,
) -> str:
    # Build query with joined Category to avoid N+1
    stmt = select(Transaction).options(selectinload(Transaction.category)).where(Transaction.user_id == user_id, not_upcoming())
    if not filters.include_deleted:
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

    # No paging here: an export is a backup, so it has to hold every matching row
    result = await db.execute(stmt)
    rows = result.scalars().all()

    output = io.StringIO()
    output.write("\ufeff")  # without this Excel garbles the rupee sign and Hindi text
    writer = csv.writer(output)

    writer.writerow([
        "date", "amount", "type", "category", "description",
        "payment_method", "notes", "is_recurring", "recurring_frequency"
    ])

    for tx in rows:
        cat_name = tx.category.name if tx.category else ""
        writer.writerow([
            tx.date.isoformat(),
            f"{tx.amount:.2f}",  # always with paise, so 45000 reads 45000.00
            tx.type,
            defuse(cat_name),
            defuse(tx.description or ""),
            defuse(tx.payment_method or ""),
            defuse(tx.notes or ""),
            str(tx.is_recurring).lower(),
            tx.recurring_frequency or "",
        ])

    return output.getvalue()