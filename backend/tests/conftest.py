import pytest
import pytest_asyncio
from sqlalchemy.ext.asyncio import create_async_engine, async_sessionmaker, AsyncSession
from app.database import Base
from app.config import get_settings

settings = get_settings()

test_engine = create_async_engine(settings.database_url, echo=False)
TestSessionLocal = async_sessionmaker(test_engine, class_=AsyncSession, expire_on_commit=False)


@pytest_asyncio.fixture(scope="session")
async def db_engine():
    async with test_engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    yield test_engine
    async with test_engine.begin() as conn:
        await conn.run_sync(Base.metadata.drop_all)
    await test_engine.dispose()


@pytest_asyncio.fixture
async def db(db_engine):
    async with TestSessionLocal() as session:
        yield session
        await session.rollback()


@pytest_asyncio.fixture
async def seeded_categories(db):
    from app.models.category import Category
    from app.models.user import User

    user_id = "00000000-0000-0000-0000-000000000001"
    # Ensure user exists
    user = await db.get(User, user_id)
    if not user:
        user = User(id=user_id, email="user@local", name="User")
        db.add(user)
        await db.flush()

    default_names = [
        "Food", "Transport", "Shopping", "Entertainment", "Bills",
        "Education", "Health", "Travel", "Subscriptions", "Personal", "Other",
    ]
    cats = {}
    for name in default_names:
        cat = Category(user_id=user_id, name=name, is_default=True)
        db.add(cat)
        await db.flush()
        cats[name] = cat
    return cats


@pytest_asyncio.fixture
async def make_budget(db):
    from app.models.budget import Budget

    async def _make(category_id, limit=1000, month=8, year=2026):
        b = Budget(
            user_id="00000000-0000-0000-0000-000000000001",
            category_id=category_id,
            monthly_limit=limit,
            month=month,
            year=year,
        )
        db.add(b)
        await db.flush()
        return b

    return _make