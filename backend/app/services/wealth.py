"""Account balances and goal progress. Every query is limited to one user."""
from datetime import date
from decimal import Decimal, ROUND_CEILING, ROUND_DOWN

from fastapi import HTTPException
from sqlalchemy import func, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app import dates
from app.models.recurring_series import RecurringSeries
from app.models.transaction import Transaction
from app.models.wealth import Account, Goal, GoalContribution, Transfer
from app.services.recurring import not_upcoming

ZERO = Decimal("0")


async def get_own_account(db: AsyncSession, user_id: str, account_id: str) -> Account:
    account = (
        await db.execute(select(Account).where(Account.id == account_id, Account.user_id == user_id))
    ).scalar_one_or_none()
    if account is None:
        raise HTTPException(status_code=404, detail="Account not found")
    return account


async def _movements(db: AsyncSession, user_id: str) -> dict:
    """{account id: money in minus money out, from its opening date up to today}."""
    today = dates.today_ist()
    moved: dict = {}

    rows = await db.execute(
        select(Transaction.account_id, Transaction.type, func.sum(Transaction.amount))
        .join(Account, Account.id == Transaction.account_id)
        .where(
            Transaction.user_id == user_id,
            Account.user_id == user_id,
            Transaction.date >= Account.opening_date,
            Transaction.date <= today,
            Transaction.deleted_at.is_(None),
            not_upcoming(),
        )
        .group_by(Transaction.account_id, Transaction.type)
    )
    for account_id, kind, total in rows.all():
        moved[account_id] = moved.get(account_id, ZERO) + (total if kind == "income" else -total)

    for side, sign in ((Transfer.to_account_id, 1), (Transfer.from_account_id, -1)):
        rows = await db.execute(
            select(side, func.sum(Transfer.amount))
            .join(Account, Account.id == side)
            .where(
                Transfer.user_id == user_id,
                Account.user_id == user_id,
                Transfer.date >= Account.opening_date,
                Transfer.date <= today,
            )
            .group_by(side)
        )
        for account_id, total in rows.all():
            moved[account_id] = moved.get(account_id, ZERO) + sign * total
    return moved


async def account_summary(db: AsyncSession, user_id: str) -> dict:
    accounts = (
        await db.execute(
            select(Account).where(Account.user_id == user_id).order_by(Account.created_at, Account.id)
        )
    ).scalars().all()
    moved = await _movements(db, user_id)
    rows = [
        {
            "id": a.id, "name": a.name, "bank": a.bank, "type": a.type, "last4": a.last4,
            "opening_balance": a.opening_balance, "opening_date": a.opening_date.isoformat(),
            "balance": a.opening_balance + moved.get(a.id, ZERO),
        }
        for a in accounts
    ]
    return {
        "accounts": rows,
        "total": sum((r["balance"] for r in rows), ZERO),
        "assets": sum((r["balance"] for r in rows if r["balance"] > 0), ZERO),
        "liabilities": -sum((r["balance"] for r in rows if r["balance"] < 0), ZERO),
    }


async def delete_account_row(db: AsyncSession, user_id: str, account_id: str):
    """Its transactions stay. They just no longer belong to an account."""
    account = await get_own_account(db, user_id, account_id)
    for model in (Transaction, RecurringSeries):
        await db.execute(
            update(model).where(model.user_id == user_id, model.account_id == account_id).values(account_id=None)
        )
    await db.delete(account)
    await db.flush()
    # A transfer with no account left on either side says nothing
    for transfer in (
        await db.execute(
            select(Transfer).where(
                Transfer.user_id == user_id,
                Transfer.from_account_id.is_(None),
                Transfer.to_account_id.is_(None),
            )
        )
    ).scalars():
        await db.delete(transfer)


async def get_own_goal(db: AsyncSession, user_id: str, goal_id: str, lock: bool = False) -> Goal:
    stmt = select(Goal).where(Goal.id == goal_id, Goal.user_id == user_id)
    if lock:  # two withdrawals at once must not both pass the check
        stmt = stmt.with_for_update()
    goal = (await db.execute(stmt)).scalar_one_or_none()
    if goal is None:
        raise HTTPException(status_code=404, detail="Goal not found")
    return goal


def _monthly_needed(remaining: Decimal, this_month: Decimal, months_left: int) -> Decimal:
    """The smallest monthly amount that finishes on time, given what already went in this month."""
    this_month = max(this_month, ZERO)
    needed = (remaining + this_month) / months_left
    if needed < this_month:  # this month is already covered, so the rest falls on later months
        needed = remaining / (months_left - 1)
    return needed.quantize(Decimal("0.01"), rounding=ROUND_CEILING)


def goal_progress(goal: Goal, saved: Decimal, this_month: Decimal, today: date) -> dict:
    remaining = max(goal.target_amount - saved, ZERO)
    # Calendar months left to save in, counting this one
    months_left = (goal.target_date.year - today.year) * 12 + goal.target_date.month - today.month + 1
    needed = None
    if remaining == 0:
        status = "done"
    elif goal.target_date < today:
        status = "overdue"
    else:
        needed = _monthly_needed(remaining, this_month, months_left)
        status = "on_track" if goal.monthly_contribution >= needed else "behind"
    percent = min(saved * 100 / goal.target_amount, Decimal("100"))
    return {
        "id": goal.id, "name": goal.name, "icon": goal.icon,
        "target_amount": goal.target_amount, "target_date": goal.target_date.isoformat(),
        "monthly_contribution": goal.monthly_contribution,
        "saved": saved, "remaining": remaining,
        # Rounded down, so an unfinished goal never reads 100%
        "percent": percent.quantize(Decimal("0.1"), rounding=ROUND_DOWN),
        "monthly_needed": needed, "status": status,
    }


async def goal_list(db: AsyncSession, user_id: str) -> list[dict]:
    goals = (
        await db.execute(select(Goal).where(Goal.user_id == user_id).order_by(Goal.target_date, Goal.created_at, Goal.id))
    ).scalars().all()
    saved = dict(
        (
            await db.execute(
                select(GoalContribution.goal_id, func.sum(GoalContribution.amount))
                .where(GoalContribution.user_id == user_id)
                .group_by(GoalContribution.goal_id)
            )
        ).all()
    )
    today = dates.today_ist()
    this_month = dict(
        (
            await db.execute(
                select(GoalContribution.goal_id, func.sum(GoalContribution.amount))
                .where(GoalContribution.user_id == user_id, GoalContribution.date >= today.replace(day=1))
                .group_by(GoalContribution.goal_id)
            )
        ).all()
    )
    return [goal_progress(g, saved.get(g.id, ZERO), this_month.get(g.id, ZERO), today) for g in goals]


async def contributions(db: AsyncSession, user_id: str, goal_id: str) -> list[GoalContribution]:
    return list(
        (
            await db.execute(
                select(GoalContribution)
                .where(GoalContribution.user_id == user_id, GoalContribution.goal_id == goal_id)
                .order_by(GoalContribution.date.desc(), GoalContribution.created_at.desc())
            )
        ).scalars()
    )


async def add_contribution(db: AsyncSession, user_id: str, goal: Goal, amount: Decimal, day: date, note=None):
    """The caller holds the lock on the goal. Saved money can never dip below zero, on any date."""
    totals: dict = {}
    for row in await contributions(db, user_id, goal.id):
        totals[row.date] = totals.get(row.date, ZERO) + row.amount
    totals[day] = totals.get(day, ZERO) + amount
    running = ZERO
    for when in sorted(totals):
        running += totals[when]
        if running < 0:
            raise HTTPException(status_code=400, detail="That is more than had been saved by that date")
    db.add(GoalContribution(user_id=user_id, goal_id=goal.id, amount=amount, date=day, note=note or None))
    await db.flush()
