import logging

from apscheduler.schedulers.asyncio import AsyncIOScheduler
from sqlalchemy import select

from app.database import SessionLocal
from app.models.recurring_series import RecurringSeries
from app.services.recurring import generate

scheduler = AsyncIOScheduler()
logger = logging.getLogger(__name__)


async def top_up_all():
    async with SessionLocal() as db:
        series_ids = (await db.execute(select(RecurringSeries.template_id))).scalars().all()

    # One transaction per series, so a broken one does not stop the rest
    for series_id in series_ids:
        try:
            async with SessionLocal() as db:
                series = await db.get(RecurringSeries, series_id, with_for_update=True)
                if series:
                    await generate(db, series)
                    await db.commit()
        except Exception:
            logger.exception("Could not top up recurring series %s", series_id)


def start_scheduler():
    scheduler.add_job(top_up_all, "interval", days=1)
    scheduler.start()
