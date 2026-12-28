from datetime import date
from decimal import Decimal
from sqlalchemy import select, func, extract
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.transaction import Transaction
from app.models.category import Category
from app.services.recurring import not_upcoming, add_months
from app import dates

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
                not_upcoming(),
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
                not_upcoming(),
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


async def get_monthly_totals(
    db: AsyncSession, user_id: str, month: int, year: int, months: int
):
    """Income, expenses and net for the months ending at the chosen one, oldest first."""
    chosen = date(year, month, 1)
    first = add_months(chosen, 1 - months)
    rows = (
        await db.execute(
            select(
                extract("year", Transaction.date).label("y"),
                extract("month", Transaction.date).label("m"),
                Transaction.type,
                func.sum(Transaction.amount),
            )
            .where(
                Transaction.user_id == user_id,
                Transaction.date >= first,
                Transaction.date < add_months(chosen, 1),
                Transaction.deleted_at.is_(None),
                not_upcoming(),
            )
            .group_by("y", "m", Transaction.type)
        )
    ).all()
    totals = {(int(y), int(m), kind): total for y, m, kind, total in rows}

    result = []
    for n in range(months):
        d = add_months(first, n)
        income = totals.get((d.year, d.month, "income"), ZERO)
        expenses = totals.get((d.year, d.month, "expense"), ZERO)
        result.append({
            "year": d.year, "month": d.month,
            "income": income, "expenses": expenses, "net": income - expenses,
        })
    return result


async def get_recent_transactions(
    db: AsyncSession, user_id: str, month: int, year: int, limit: int = 5
):
    """The latest transactions dated in the chosen month."""
    first = date(year, month, 1)
    return (
        await db.execute(
            select(Transaction)
            .where(
                Transaction.user_id == user_id,
                Transaction.date >= first,
                Transaction.date < add_months(first, 1),
                Transaction.deleted_at.is_(None),
                not_upcoming(),
            )
            .order_by(Transaction.date.desc(), Transaction.created_at.desc(), Transaction.id)
            .limit(limit)
        )
    ).scalars().all()


async def has_transactions(db: AsyncSession, user_id: str) -> bool:
    """False for a new user. Trashed and upcoming rows do not count."""
    found = await db.execute(
        select(Transaction.id)
        .where(Transaction.user_id == user_id, Transaction.deleted_at.is_(None), not_upcoming())
        .limit(1)
    )
    return found.first() is not None


async def first_transaction_date(db: AsyncSession, user_id: str) -> date | None:
    """Charts show "No data yet" for the months before this. Trashed and upcoming rows do not count."""
    found = await db.execute(
        select(func.min(Transaction.date))
        .where(Transaction.user_id == user_id, Transaction.deleted_at.is_(None), not_upcoming())
    )
    return found.scalar()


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
                not_upcoming(),
            )
            .group_by(Category.name)
            .order_by(Category.name)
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
                not_upcoming(),
            )
            .group_by("y", "m")
            .order_by("y", "m")
        )
    ).all()

    if not rows:
        return []  # nothing spent yet: show the empty state, not a row of zeros

    totals = {(int(y), int(m)): Decimal(str(total)) for y, m, total in rows}
    this_month = dates.today_ist().replace(day=1)
    trend = []
    for back in range(months - 1, -1, -1):
        d = add_months(this_month, -back)
        trend.append({"year": d.year, "month": d.month, "total": totals.get((d.year, d.month), ZERO)})
    return trend


async def compare_months(
    db: AsyncSession, user_id: str, m1: int, y1: int, m2: int, y2: int
):
    first = await get_monthly_summary(db, user_id, m1, y1)
    second = await get_monthly_summary(db, user_id, m2, y2)

    return {
        "month1_total": first["expenses"],
        "month2_total": second["expenses"],
        "month1_income": first["income"],
        "month2_income": second["income"],
        "delta": second["expenses"] - first["expenses"],
    }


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
                not_upcoming(),
            )
            .group_by("top_cat_id")
            .order_by("top_cat_id")
        )
    ).all()

    # Get category names for top-level categories
    result = []
    for top_cat_id, total in rows:
        cat = await db.get(Category, top_cat_id)
        if cat and cat.user_id == user_id:
            result.append({"category": cat.name, "total": Decimal(str(total))})
    return result