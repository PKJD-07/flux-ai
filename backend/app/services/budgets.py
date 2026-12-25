from decimal import Decimal
from datetime import datetime, timezone
from sqlalchemy import select, func, extract
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.budget import Budget
from app.models.transaction import Transaction
from app.models.category import Category
from app.services.categories import get_own_category


def _status(spent: Decimal, limit: Decimal) -> str:
    if limit <= 0:
        return "over" if spent > 0 else "on_track"
    ratio = spent / limit
    if ratio >= Decimal("1.0"):
        return "over"
    if ratio >= Decimal("0.8"):
        return "warning"
    return "on_track"


async def compute_budget_progress(
    db: AsyncSession, user_id: str, month: int, year: int
):
    spent_q = (
        select(
            Transaction.category_id,
            func.coalesce(func.sum(Transaction.amount), Decimal("0")).label("spent"),
        )
        .where(
            Transaction.user_id == user_id,
            Transaction.type == "expense",
            extract("month", Transaction.date) == month,
            extract("year", Transaction.date) == year,
            Transaction.deleted_at.is_(None),
        )
        .group_by(Transaction.category_id)
    ).subquery()

    budgets = (
        await db.execute(
            select(Budget, spent_q.c.spent, Category.name)
            .outerjoin(spent_q, Budget.category_id == spent_q.c.category_id)
            .outerjoin(Category, Budget.category_id == Category.id)
            .where(
                Budget.user_id == user_id,
                Budget.month == month,
                Budget.year == year,
                Budget.deleted_at.is_(None),
            )
        )
    ).all()

    result = []
    for b, spent, cat_name in budgets:
        result.append({
            "id": b.id,
            "category_id": b.category_id,
            "category_name": cat_name if cat_name else b.category_id,
            "monthly_limit": b.monthly_limit,
            "spent": Decimal(str(spent or Decimal("0"))),
            "status": _status(Decimal(str(spent or Decimal("0"))), b.monthly_limit),
        })
    return result


async def upsert_budget(
    db: AsyncSession, user_id: str, category_id: str, month: int, year: int, limit: Decimal
):
    await get_own_category(db, user_id, category_id)
    existing = (
        await db.execute(
            select(Budget).where(
                Budget.user_id == user_id,
                Budget.category_id == category_id,
                Budget.month == month,
                Budget.year == year,
            )
        )
    ).scalar_one_or_none()

    if existing:
        existing.monthly_limit = limit
        existing.deleted_at = None
        await db.flush()
        await db.refresh(existing)
        return existing

    b = Budget(
        user_id=user_id,
        category_id=category_id,
        month=month,
        year=year,
        monthly_limit=limit,
    )
    db.add(b)
    await db.flush()
    return b


async def soft_delete_budget(db: AsyncSession, user_id: str, budget_id: str):
    b = (
        await db.execute(
            select(Budget).where(
                Budget.id == budget_id, Budget.user_id == user_id
            )
        )
    ).scalar_one_or_none()
    if b is None:
        from fastapi import HTTPException
        raise HTTPException(status_code=404, detail="Budget not found")
    b.deleted_at = datetime.now(timezone.utc)
    await db.flush()
    return b


async def restore_budget(db: AsyncSession, user_id: str, budget_id: str):
    b = (
        await db.execute(
            select(Budget).where(
                Budget.id == budget_id, Budget.user_id == user_id
            )
        )
    ).scalar_one_or_none()
    if b is None:
        from fastapi import HTTPException
        raise HTTPException(status_code=404, detail="Budget not found")
    b.deleted_at = None
    await db.flush()
    await db.refresh(b)
    return b