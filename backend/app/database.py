import ssl
import uuid
from sqlalchemy.engine import make_url
from sqlalchemy.ext.asyncio import create_async_engine, async_sessionmaker, AsyncSession
from sqlalchemy.orm import DeclarativeBase
from app.config import get_settings

settings = get_settings()

# Neon's connection string is written for libpq. asyncpg needs its own driver
# name and rejects these two parameters, so SSL is set up here instead.
url = make_url(settings.database_url)
url = url.set(drivername="postgresql+asyncpg")
url = url.difference_update_query(["sslmode", "channel_binding"])

engine = create_async_engine(
    url,
    echo=False,
    hide_parameters=True,  # keep entered data out of error logs
    # Checks the server certificate and host name
    connect_args={"ssl": ssl.create_default_context(), "timeout": 30},  # Neon can take a while to wake
    pool_size=3,
    max_overflow=2,
    pool_pre_ping=True,  # Neon drops connections when it sleeps (5 idle minutes)
    pool_recycle=240,
)
SessionLocal = async_sessionmaker(engine, class_=AsyncSession, expire_on_commit=False)


class Base(DeclarativeBase):
    pass


def new_id() -> str:
    return str(uuid.uuid4())


async def get_session() -> AsyncSession:
    async with SessionLocal() as session:
        try:
            yield session
            await session.commit()
        except Exception:
            await session.rollback()
            raise