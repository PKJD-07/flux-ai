"""Figures for the Income, Expenses and Cash Flow pages."""
from datetime import date
from decimal import Decimal, ROUND_HALF_UP

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.category import Category
from app.models.transaction import Transaction
from app.services.aggregation import ZERO, first_transaction_date, get_monthly_totals
from app.services.recurring import add_months, not_upcoming

HISTORY_MONTHS = 12


def _percent(part: Decimal, whole: Decimal) -> Decimal | None:
    if whole <= 0:
        return None
    return (part * 100 / whole).quantize(Decimal("0.1"), rounding=ROUND_HALF_UP)


async def _category_totals(db: AsyncSession, user_id: str, kind: str, first: date) -> dict:
    """{(top category id, is recurring): (total, count)} for the month starting at `first`."""
    top = func.coalesce(Category.parent_category_id, Category.id).label("top")
    recurring = func.coalesce(Transaction.is_recurring, False).label("recurring")
    rows = (
        await db.execute(
            select(top, recurring, func.sum(Transaction.amount), func.count())
            .join(Category, Category.id == Transaction.category_id)
            .where(
                Transaction.user_id == user_id,
                Transaction.type == kind,
                Transaction.date >= first,
                Transaction.date < add_months(first, 1),
                Transaction.deleted_at.is_(None),
                not_upcoming(),
            )
            .group_by("top", "recurring")
        )
    ).all()
    return {(cat_id, is_recurring): (total, count) for cat_id, is_recurring, total, count in rows}


async def _category_names(db: AsyncSession, user_id: str) -> dict:
    rows = await db.execute(select(Category.id, Category.name).where(Category.user_id == user_id))
    return dict(rows.all())


async def income_page(db: AsyncSession, user_id: str, month: int, year: int) -> dict:
    totals = await _category_totals(db, user_id, "income", date(year, month, 1))
    names = await _category_names(db, user_id)
    total = sum((amount for amount, _ in totals.values()), ZERO)
    recurring_total = sum((amount for (_, rec), (amount, _) in totals.items() if rec), ZERO)

    sources = [
        {
            "category_id": cat_id,
            "category_name": names.get(cat_id, "Unknown category"),
            "recurring": recurring,
            "total": amount,
            "count": count,
            "percent": _percent(amount, total),
        }
        for (cat_id, recurring), (amount, count) in totals.items()
    ]
    sources.sort(key=lambda s: (-s["total"], s["category_name"], not s["recurring"]))

    history = await get_monthly_totals(db, user_id, month, year, HISTORY_MONTHS)
    first_date = await first_transaction_date(db, user_id)
    return {
        "has_transactions": first_date is not None,
        "first_date": first_date,
        "total": total,
        "recurring_total": recurring_total,
        "variable_total": total - recurring_total,
        "recurring_percent": _percent(recurring_total, total),
        "variable_percent": _percent(total - recurring_total, total),
        "sources": sources,
        "history": [{"year": m["year"], "month": m["month"], "total": m["income"]} for m in history],
    }


async def expenses_page(db: AsyncSession, user_id: str, month: int, year: int) -> dict:
    first = date(year, month, 1)
    now = await _category_totals(db, user_id, "expense", first)
    before = await _category_totals(db, user_id, "expense", add_months(first, -1))
    names = await _category_names(db, user_id)

    def by_category(totals):
        result = {}
        for (cat_id, _), (amount, _count) in totals.items():
            result[cat_id] = result.get(cat_id, ZERO) + amount
        return result

    current, previous = by_category(now), by_category(before)
    total = sum(current.values(), ZERO)

    categories = []
    # Categories spent on last month but not this one are listed too, so the drop shows
    for cat_id in current.keys() | previous.keys():
        amount, last = current.get(cat_id, ZERO), previous.get(cat_id, ZERO)
        categories.append({
            "category_id": cat_id,
            "category_name": names.get(cat_id, "Unknown category"),
            "total": amount,
            "percent": _percent(amount, total),
            "previous": last,
            "change": amount - last,
            "change_percent": _percent(amount - last, last),  # none when there was nothing before
        })
    categories.sort(key=lambda c: (-c["total"], -c["previous"], c["category_name"]))

    history = await get_monthly_totals(db, user_id, month, year, HISTORY_MONTHS)
    first_date = await first_transaction_date(db, user_id)
    return {
        "has_transactions": first_date is not None,
        "first_date": first_date,
        "total": total,
        "categories": categories,
        "history": [{"year": m["year"], "month": m["month"], "total": m["expenses"]} for m in history],
    }


async def cash_flow_page(db: AsyncSession, user_id: str, month: int, year: int) -> dict:
    months = await get_monthly_totals(db, user_id, month, year, HISTORY_MONTHS)
    for m in months:
        m["savings_rate"] = m["net"] / m["income"] if m["income"] > 0 else None
    # Over the months that have anything in them, so empty ones do not drag the figures to zero
    nets = [m["net"] for m in months if m["income"] or m["expenses"]]
    first_date = await first_transaction_date(db, user_id)
    return {
        "has_transactions": first_date is not None,
        "first_date": first_date,
        "net_range": {
            "min": min(nets),
            "average": (sum(nets, ZERO) / len(nets)).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP),
            "max": max(nets),
        } if nets else None,
        "months": months,
        "totals": {key: sum((m[key] for m in months), ZERO) for key in ("income", "expenses", "net")},
    }
