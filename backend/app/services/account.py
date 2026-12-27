"""Download everything, or delete everything."""
from datetime import date, datetime
from decimal import Decimal

from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.ai_cache import AIInsightCache
from app.models.ai_usage import AIUsage
from app.models.budget import Budget
from app.models.category import Category
from app.models.learn import LessonDone
from app.models.receipt import Receipt
from app.models.recurring_series import RecurringSeries
from app.models.transaction import Transaction
from app.models.user import User
from app.models.wealth import Account, Goal, GoalContribution, Transfer
from app.services.ai_limits import insights_scope

# Every table with a user_id, in an order that is safe to delete
USER_TABLES = (
    Receipt, AIInsightCache, RecurringSeries, Budget, Transaction, Category,
    GoalContribution, Goal, Transfer, Account, LessonDone,
)


def _plain(value):
    if isinstance(value, Decimal):
        return str(value)
    if isinstance(value, (date, datetime)):
        return value.isoformat()
    if isinstance(value, list):
        return [_plain(v) for v in value]
    return value


def _row(obj, skip=()) -> dict:
    return {c.key: _plain(getattr(obj, c.key)) for c in obj.__table__.columns if c.key not in skip}


async def export_account(db: AsyncSession, user: User) -> dict:
    data = {"user": _row(user, skip=("session_version", "recurring_topped_up_on"))}
    for model in USER_TABLES:
        rows = (await db.execute(select(model).where(model.user_id == user.id))).scalars().all()
        data[model.__tablename__] = [_row(r) for r in rows]
    usage = (await db.execute(select(AIUsage).where(AIUsage.scope.in_([user.id, insights_scope(user.id)])))).scalars().all()
    data["ai_usage"] = [
        {"day": _plain(u.day), "kind": "insights" if u.scope != user.id else "question", "count": u.count}
        for u in usage
    ]
    return data


async def delete_account(db: AsyncSession, user_id: str) -> list[str]:
    """Permanently delete the user. Returns receipt files to remove after the commit."""
    # Lock the series first, the same order as the daily job, so the two cannot deadlock
    await db.execute(select(RecurringSeries.template_id).where(RecurringSeries.user_id == user_id).with_for_update())
    # The lock makes the daily job wait instead of adding rows halfway through
    user = (await db.execute(select(User).where(User.id == user_id).with_for_update())).scalar_one()
    files = list(
        (await db.execute(select(Receipt.file_path).where(Receipt.user_id == user_id))).scalars()
    )
    for model in USER_TABLES:
        await db.execute(delete(model).where(model.user_id == user_id))
    await db.execute(delete(AIUsage).where(AIUsage.scope.in_([user_id, insights_scope(user_id)])))
    await db.delete(user)
    await db.flush()
    return files
