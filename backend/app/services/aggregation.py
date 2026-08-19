from decimal import Decimal
from sqlalchemy import select, func, extract
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.transaction import Transaction
from app.models.category import Category

ZERO = Decimal("0")


async def get_monthly_summary(
    db: AsyncSession, user_id: str, month: int, year: int
):
    income = (
        await db.execute(
            select(func.coalesce(func.sum(Transaction.amount), ZERO))
            .where(
                Transaction.user_id == user_id,
                Transaction.type == "income",
                extract("month", Transaction.date) == month,
                extract("year", Transaction.date) == year,
                Transaction.deleted_at.is_(None),
            )
        )
    ).scalar() or ZERO

    expenses = (
        await db.execute(
            select(func.coalesce(func.sum(Transaction.amount), ZERO))
            .where(
                Transaction.user_id == user_id,
                Transaction.type == "expense",
                extract("month", Transaction.date) == month,
                extract("year", Transaction.date) == year,
                Transaction.deleted_at.is_(None),
            )
        )
    ).scalar() or ZERO

    savings = income - expenses
    rate = (savings / income) if income > ZERO else ZERO

    return {
        "income": Decimal(str(income)),
        "expenses": Decimal(str(expenses)),
        "savings": Decimal(str(savings)),
        "savings_rate": Decimal(str(rate)),
    }


async def get_spending_by_category(
    db: AsyncSession, user_id: str, month: int, year: int
):
    rows = (
        await db.execute(
            select(
                Category.name,
                func.coalesce(func.sum(Transaction.amount), ZERO).label("total"),
            )
            .join(Transaction, Transaction.category_id == Category.id)
            .where(
                Transaction.user_id == user_id,
                Transaction.type == "expense",
                extract("month", Transaction.date) == month,
                extract("year", Transaction.date) == year,
                Transaction.deleted_at.is_(None),
                Category.deleted_at.is_(None),
            )
            .group_by(Category.name)
        )
    ).all()

    return [{"category": name, "total": Decimal(str(total))} for name, total in rows]


async def get_spending_trend(
    db: AsyncSession, user_id: str, months: int
):
    rows = (
        await db.execute(
            select(
                extract("year", Transaction.date).label("y"),
                extract("month", Transaction.date).label("m"),
                func.coalesce(func.sum(Transaction.amount), ZERO).label("total"),
            )
            .where(
                Transaction.user_id == user_id,
                Transaction.type == "expense",
                Transaction.deleted_at.is_(None),
            )
            .group_by("y", "m")
            .order_by("y", "m")
        )
    ).all()

    return [
        {"year": int(y), "month": int(m), "total": Decimal(str(total))}
        for y, m, total in rows
    ][-months:]


async def compare_months(
    db: AsyncSession, user_id: str, m1: int, y1: int, m2: int, y2: int
):
    async def _sum(m: int, y: int):
        return (
            await db.execute(
                select(func.coalesce(func.sum(Transaction.amount), ZERO))
                .where(
                    Transaction.user_id == user_id,
                    Transaction.type == "expense",
                    extract("month", Transaction.date) == m,
                    extract("year", Transaction.date) == y,
                    Transaction.deleted_at.is_(None),
                )
            )
        ).scalar() or ZERO

    a = Decimal(str(await _sum(m1, y1)))
    b = Decimal(str(await _sum(m2, y2)))

    return {"month1_total": a, "month2_total": b, "delta": b - a}


async def get_spending_by_top_category(
    db: AsyncSession, user_id: str, month: int, year: int
):
    rows = (
        await db.execute(
            select(
                func.coalesce(Category.parent_category_id, Category.id).label("top_cat_id"),
                func.coalesce(func.sum(Transaction.amount), ZERO).label("total"),
            )
            .join(Transaction, Transaction.category_id == Category.id)
            .where(
                Transaction.user_id == user_id,
                Transaction.type == "expense",
                extract("month", Transaction.date) == month,
                extract("year", Transaction.date) == year,
                Transaction.deleted_at.is_(None),
                Category.deleted_at.is_(None),
            )
            .group_by("top_cat_id")
        )
    ).all()

    # Get category names for top-level categories
    result = []
    for top_cat_id, total in rows:
        cat = await db.get(Category, top_cat_id)
        if cat and not cat.deleted_at:
            result.append({"category": cat.name, "total": Decimal(str(total))})
    return result