from apscheduler.schedulers.asyncio import AsyncIOScheduler
from sqlalchemy import select

from app.database import get_session
from app.models.transaction import Transaction
from app.services.recurring import generate_future_instances

scheduler = AsyncIOScheduler()


async def top_up_all():
    async for db in get_session():
        templates = (
            await db.execute(
                select(Transaction).where(
                    Transaction.recurring_parent_id.is_(None),
                    Transaction.recurring_frequency.is_not(None),
                )
            )
        ).scalars().all()
        for t in templates:
            await generate_future_instances(db, t.user_id, t, months_ahead=12)


def start_scheduler():
    scheduler.add_job(top_up_all, "interval", days=1)
    scheduler.start()