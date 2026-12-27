from logging.config import fileConfig
from alembic import context
from sqlalchemy.engine import Connection
from sqlalchemy.pool import NullPool
from app.database import engine, Base, direct_url, make_engine
from app import models  # noqa: F401 ensure models imported

config = context.config
if config.config_file_name:
    # Keeps the app's own warnings, such as "Database not ready", in the build log
    fileConfig(config.config_file_name, disable_existing_loggers=False)
target_metadata = Base.metadata


def run_migrations_offline():
    context.configure(url=engine.url, target_metadata=target_metadata, literal_binds=True, compare_type=True)
    with context.begin_transaction():
        context.run_migrations()


def do_run_migrations(connection: Connection):
    context.configure(connection=connection, target_metadata=target_metadata, compare_type=True)
    with context.begin_transaction():
        context.run_migrations()


async def run_migrations_online():
    # Neon advises against running migrations through its pooler
    direct = make_engine(direct_url(engine.url), poolclass=NullPool)
    async with direct.connect() as connection:
        await connection.run_sync(do_run_migrations)
    await direct.dispose()


if context.is_offline_mode():
    run_migrations_offline()
else:
    import asyncio
    asyncio.run(run_migrations_online())