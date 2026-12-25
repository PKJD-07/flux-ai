import os
import subprocess
import sys
from pathlib import Path

import httpx
import pytest
import pytest_asyncio
from sqlalchemy import select, text
from sqlalchemy.engine import make_url

from app.config import Settings

BACKEND_DIR = Path(__file__).resolve().parents[1]
USER_ID = "00000000-0000-0000-0000-000000000001"

# Tests drop every table, so they only ever run against a test database
settings = Settings()
test_url = settings.test_database_url
if not test_url:
    raise pytest.UsageError("Set TEST_DATABASE_URL in backend/.env before running the tests.")
# These would override the host or name checked below
if {"host", "database"} & set(make_url(test_url).query):
    raise pytest.UsageError("Refusing to run: remove 'host' and 'database' from the TEST_DATABASE_URL parameters.")


def database_of(url):
    """Which database a URL points at. Neon's pooled and direct hosts are the same one."""
    parsed = make_url(url)
    return (parsed.host or "").replace("-pooler", ""), parsed.port or 5432, parsed.database


if settings.database_url and database_of(test_url) == database_of(settings.database_url):
    raise pytest.UsageError("Refusing to run: TEST_DATABASE_URL points at the same database as DATABASE_URL.")
if "test" not in (make_url(test_url).database or "").lower():
    raise pytest.UsageError("Refusing to run: the TEST_DATABASE_URL database name must contain 'test'.")

# Point the whole app at the test database before the engine is created
os.environ["DATABASE_URL"] = test_url
os.environ["GROQ_API_KEY"] = ""  # no real AI calls from tests
os.environ["JWT_SECRET"] = "dev-secret-change-in-production"  # dev mode, no login needed

from app.database import SessionLocal, engine  # noqa: E402


@pytest_asyncio.fixture(scope="session")
async def db_engine():
    async with engine.begin() as conn:
        await conn.execute(text("DROP SCHEMA public CASCADE"))
        await conn.execute(text("CREATE SCHEMA public"))
    await engine.dispose()
    subprocess.run([sys.executable, "-m", "alembic", "upgrade", "head"], cwd=BACKEND_DIR, check=True)
    yield engine
    await engine.dispose()


@pytest_asyncio.fixture(autouse=True)
async def clean_database(db_engine):
    """Put the database back to its freshly migrated state after each test."""
    yield
    async with db_engine.begin() as conn:
        for statement in (
            "DELETE FROM ai_insight_cache",
            "DELETE FROM receipts",
            "DELETE FROM transactions",
            "DELETE FROM budgets",
            "DELETE FROM categories WHERE is_custom",
            "UPDATE categories SET deleted_at = NULL",
            f"DELETE FROM users WHERE id <> '{USER_ID}'",
        ):
            await conn.execute(text(statement))


@pytest_asyncio.fixture
async def client(db_engine):
    from app.main import app

    transport = httpx.ASGITransport(app=app)
    async with httpx.AsyncClient(transport=transport, base_url="http://test/api/v1") as c:
        yield c


@pytest.fixture
def set_today(monkeypatch):
    """Freeze "today" (India) for code that reads it through app.dates."""
    def _set(day):
        monkeypatch.setattr("app.dates.today_ist", lambda: day)

    return _set


@pytest_asyncio.fixture
async def db(db_engine):
    async with SessionLocal() as session:
        yield session
        await session.rollback()


@pytest_asyncio.fixture
async def seeded_categories(db):
    from app.models.category import Category

    rows = await db.execute(select(Category).where(Category.user_id == USER_ID))
    return {c.name: c for c in rows.scalars()}


@pytest_asyncio.fixture
async def make_budget(db):
    from app.models.budget import Budget

    async def _make(category_id, limit=1000, month=8, year=2026):
        b = Budget(
            user_id=USER_ID,
            category_id=category_id,
            monthly_limit=limit,
            month=month,
            year=year,
        )
        db.add(b)
        await db.flush()
        return b

    return _make
