"""Daily AI limits, counted in the database so restarts do not reset them."""
from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app import dates
from app.config import get_settings
from app.models.ai_usage import AIUsage
from app.models.user import User

APP_SCOPE = "app"


class AILimitReached(HTTPException):
    def __init__(self, message: str):
        super().__init__(status_code=429, detail=message)


async def _add_one(db: AsyncSession, scope: str, limit: int) -> bool:
    """Count one call unless the limit is already used up. Safe when two requests arrive together."""
    if limit <= 0:
        return False
    stmt = (
        insert(AIUsage)
        .values(scope=scope, day=dates.today_ist(), count=1)
        .on_conflict_do_update(
            index_elements=[AIUsage.scope, AIUsage.day],
            set_={"count": AIUsage.count + 1},
            where=AIUsage.count < limit,
        )
        .returning(AIUsage.count)
    )
    return (await db.execute(stmt)).first() is not None


def insights_scope(user_id: str) -> str:
    """Insights are counted apart from questions. Fits the 36 characters of the column."""
    return "i:" + user_id.replace("-", "")


async def count_ai_call(db: AsyncSession, user_id: str, insights: bool = False):
    """Call before each request to the AI provider."""
    settings = get_settings()
    # Waits if the account is being deleted, so no count is left behind for it
    lock = select(User.id).where(User.id == user_id).with_for_update(read=True, key_share=True)
    if await db.scalar(lock) is None:
        raise HTTPException(401, "Please sign in")

    scope, limit = user_id, settings.ai_user_daily_limit
    if insights:
        scope, limit = insights_scope(user_id), settings.ai_user_daily_insights_limit
    # Raising rolls the request back, so a refused call is not counted against anyone
    if not await _add_one(db, scope, limit):
        raise AILimitReached(f"You have used all {limit} AI questions for today. Try again tomorrow.")
    if not await _add_one(db, APP_SCOPE, settings.ai_app_daily_limit):
        raise AILimitReached("Flux AI has reached today's limit for everyone. Try again tomorrow.")
    # Saved before the slow AI call, so a failure does not give the quota back
    await db.commit()


async def count_ai_retry(db: AsyncSession) -> bool:
    """A second request for the same question counts for the app, not against the user."""
    allowed = await _add_one(db, APP_SCOPE, get_settings().ai_app_daily_limit)
    await db.commit()
    return allowed
