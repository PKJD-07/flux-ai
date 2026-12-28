from decimal import Decimal, ROUND_DOWN
from datetime import datetime, timezone
from sqlalchemy import select, func, extract
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.budget import Budget
from app.models.transaction import Transaction
from app.models.category import Category
from app.services.categories import get_active_category
from app.services.recurring import not_upcoming


def _status(spent: Decimal, limit: Decimal) -> str:
    if limit <= 0:
        return "over" if spent > 0 else "on_track"
    ratio = spent / limit
    if ratio >= Decimal("1.0"):
        return "over"
    if ratio >= Decimal("0.8"):
        return "warning"
    return "on_track"


def _percent_used(spent: Decimal, limit: Decimal) -> Decimal:
    if limit <= 0:
        return Decimal("100") if spent > 0 else Decimal("0")
    # Rounded down, so 99.96% never reads as 100% while the status is still "warning"
    return (spent * 100 / limit).quantize(Decimal("0.1"), rounding=ROUND_DOWN)


async def compute_budget_progress(
    db: AsyncSession, user_id: str, month: int, year: int
):
    spending = (
        await db.execute(
            select(
                Transaction.category_id,
                Category.parent_category_id,
                func.sum(Transaction.amount),
            )
            .join(Category, Category.id == Transaction.category_id)
            .where(
                Transaction.user_id == user_id,
                Transaction.type == "expense",
                extract("month", Transaction.date) == month,
                extract("year", Transaction.date) == year,
                Transaction.deleted_at.is_(None),
                not_upcoming(),
            )
            .group_by(Transaction.category_id, Category.parent_category_id)
        )
    ).all()

    budgets = (
        await db.execute(
            select(Budget, Category.name)
            .outerjoin(Category, Budget.category_id == Category.id)
            .where(
                Budget.user_id == user_id,
                Budget.month == month,
                Budget.year == year,
                Budget.deleted_at.is_(None),
            )
            .order_by(Category.name, Budget.id)
        )
    ).all()

    result = []
    for b, cat_name in budgets:
        # A budget on a parent category covers its subcategories too
        spent = sum(
            (total for cat_id, parent_id, total in spending if b.category_id in (cat_id, parent_id)),
            Decimal("0"),
        )
        result.append({
            "id": b.id,
            "category_id": b.category_id,
            "category_name": cat_name or "Unknown category",
            "monthly_limit": b.monthly_limit,
            "spent": spent,
            "remaining": b.monthly_limit - spent,
            "percent_used": _percent_used(spent, b.monthly_limit),
            "status": _status(spent, b.monthly_limit),
        })
    return result


async def upsert_budget(
    db: AsyncSession, user_id: str, category_id: str, month: int, year: int, limit: Decimal
):
    await get_active_category(db, user_id, category_id, "expense")  # budgets are for spending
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


async def copy_previous_budgets(db: AsyncSession, user_id: str, month: int, year: int) -> int:
    """Give the chosen month last month's limits. Budgets it already has are left alone."""
    last_month, last_year = (month - 1, year) if month > 1 else (12, year - 1)
    previous = (
        await db.execute(
            select(Budget)
            .join(Category, Category.id == Budget.category_id)
            .where(
                Budget.user_id == user_id,
                Budget.month == last_month,
                Budget.year == last_year,
                Budget.deleted_at.is_(None),
                Category.deleted_at.is_(None),
            )
        )
    ).scalars().all()
    current = set(
        (
            await db.execute(
                select(Budget.category_id).where(
                    Budget.user_id == user_id,
                    Budget.month == month,
                    Budget.year == year,
                    Budget.deleted_at.is_(None),
                )
            )
        ).scalars()
    )
    missing = [b for b in previous if b.category_id not in current]
    for b in missing:
        # upsert also brings back a budget that was deleted from this month
        await upsert_budget(db, user_id, b.category_id, month, year, b.monthly_limit)
    return len(missing)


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