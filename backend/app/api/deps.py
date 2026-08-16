from app.config import get_settings
from app.database import get_session
from sqlalchemy.ext.asyncio import AsyncSession


async def get_current_user_id() -> str:
    return get_settings().default_user_id


async def get_db() -> AsyncSession:
    async for s in get_session():
        yield s