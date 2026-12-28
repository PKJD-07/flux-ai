import asyncio
import logging
import ssl
import uuid

import asyncpg
from sqlalchemy.engine import make_url
from sqlalchemy.ext.asyncio import create_async_engine, async_sessionmaker, AsyncSession
from sqlalchemy.orm import DeclarativeBase
from app.config import get_settings

logger = logging.getLogger(__name__)
settings = get_settings()

# Neon's connection string is written for libpq. asyncpg needs its own driver
# name and rejects these two parameters, so SSL is set up here instead.
url = make_url(settings.database_url)
url = url.set(drivername="postgresql+asyncpg")
url = url.difference_update_query(["sslmode", "channel_binding"])

CONNECT_ATTEMPTS = 3
# Only failures to reach the server. A wrong password fails at once
NOT_READY = (OSError, TimeoutError, asyncpg.CannotConnectNowError, asyncpg.PostgresConnectionError)


async def connect_when_ready(*args, **kwargs):
    """asyncpg.connect, tried again while a sleeping Neon database starts up."""
    for attempt in range(1, CONNECT_ATTEMPTS + 1):
        try:
            return await asyncpg.connect(*args, **kwargs)
        except ssl.SSLError:  # a bad certificate will not get better
            raise
        except NOT_READY as error:
            if attempt == CONNECT_ATTEMPTS:
                raise
            logger.warning("Database not ready (%s), trying again", type(error).__name__)
            await asyncio.sleep(attempt)


def direct_url(pooled):
    """Neon's address without its connection pooler. Other addresses are unchanged."""
    return pooled.set(host=(pooled.host or "").replace("-pooler.", ".", 1))


def make_engine(database_url, **options):
    # Encrypted, with the certificate and host name checked. A database on this same
    # machine, such as the temporary one in the GitHub tests, has no certificate
    local = database_url.host in ("localhost", "127.0.0.1")
    return create_async_engine(
        database_url,
        echo=False,
        hide_parameters=True,  # keep entered data out of error logs
        connect_args={
            "ssl": False if local else ssl.create_default_context(),
            "timeout": 30,  # Neon can take a while to wake
            "async_creator_fn": connect_when_ready,
            # Neon's pooled address hands each transaction to any server connection,
            # so prepared statements are not cached and never share a name
            "statement_cache_size": 0,
            "prepared_statement_cache_size": 0,
            "prepared_statement_name_func": lambda: f"__asyncpg_{uuid.uuid4()}__",
        },
        **options,
    )


engine = make_engine(
    url,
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