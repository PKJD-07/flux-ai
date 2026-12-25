from datetime import date, datetime, timezone
from typing import Optional
from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.transaction import Transaction


def is_template(t: Transaction) -> bool:
    return t.recurring_parent_id is None and t.recurring_frequency is not None


async def apply_scope_to_series(
    db: AsyncSession,
    user_id: str,
    transaction_id: str,
    scope: str,
    op: str,
):
    """
    Apply an operation to a transaction or its recurring series.

    Args:
        db: Database session
        user_id: User ID
        transaction_id: The transaction ID (template or instance)
        scope: "this" (single transaction) or "future" (template + all future instances)
        op: "delete" or "patch"

    Returns:
        List of affected transactions (for patch) or empty list (for delete)
    """
    t = (
        await db.execute(
            select(Transaction).where(
                Transaction.id == transaction_id, Transaction.user_id == user_id
            )
        )
    ).scalar_one_or_none()

    if not t:
        return None

    if scope == "this":
        if op == "delete":
            t.deleted_at = datetime.now(timezone.utc)
            await db.flush()
        return [t] if op == "patch" else []
    else:  # future
        today = date.today()
        if is_template(t):
            parent_id = t.id
        else:
            parent_id = t.recurring_parent_id

        # Without this, "== None" would match every non-recurring transaction
        if parent_id is None:
            parent_id = t.id

        q = select(Transaction).where(
            (Transaction.id == parent_id) | (Transaction.recurring_parent_id == parent_id),
            Transaction.date >= today,
            Transaction.user_id == user_id,
        )
        targets = list((await db.execute(q)).scalars().all())

        if op == "delete":
            for r in targets:
                r.deleted_at = datetime.now(timezone.utc)
            await db.flush()
            return []
        else:  # patch
            await db.flush()
            return targets


def _add_month(d: date, n: int) -> date:
    import calendar
    month = d.month - 1 + n
    year = d.year + month // 12
    month = month % 12 + 1
    day = min(d.day, calendar.monthrange(year, month)[1])
    return date(year, month, day)


def _next_date(d: date, freq: str) -> date:
    from datetime import timedelta
    if freq == "weekly":
        return d + timedelta(days=7)
    if freq == "monthly":
        return _add_month(d, 1)
    if freq == "yearly":
        return _add_month(d, 12)
    raise ValueError(f"Unknown frequency: {freq}")


async def generate_future_instances(
    db: AsyncSession,
    user_id: str,
    template: Transaction,
    months_ahead: int = 12,
):
    # First, check existing instances to avoid duplicates
    existing_instances = (
        await db.execute(
            select(Transaction.date).where(
                Transaction.recurring_parent_id == template.id,
                Transaction.user_id == user_id,
                Transaction.deleted_at.is_(None),
            )
        )
    ).scalars().all()

    existing_dates = {d for d in existing_instances}

    created = []
    today = date.today()
    cursor = template.date
    count = 0
    while count < months_ahead:
        cursor = _next_date(cursor, template.recurring_frequency)
        if cursor <= today:
            continue
        if cursor in existing_dates:
            continue
        inst = Transaction(
            user_id=user_id,
            amount=template.amount,
            type=template.type,
            category_id=template.category_id,
            description=template.description,
            date=cursor,
            payment_method=template.payment_method,
            is_recurring=True,
            recurring_frequency=template.recurring_frequency,
            recurring_parent_id=template.id,
        )
        db.add(inst)
        created.append(inst)
        existing_dates.add(cursor)
        count += 1
    await db.flush()
    return created