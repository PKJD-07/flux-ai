"""Tests wipe and fill tables, so they only ever run against a test database."""
from sqlalchemy.engine import make_url

from app.config import Settings


def database_of(url):
    """Which database a URL points at. Neon's pooled and direct hosts are the same one."""
    parsed = make_url(url)
    return (parsed.host or "").replace("-pooler", ""), parsed.port or 5432, parsed.database


def checked_test_url() -> str:
    """TEST_DATABASE_URL, or a ValueError saying why it is not safe to use."""
    settings = Settings()
    test_url = settings.test_database_url
    if not test_url:
        raise ValueError("Set TEST_DATABASE_URL in backend/.env before running the tests.")
    # These would override the host or name checked below
    if {"host", "database"} & set(make_url(test_url).query):
        raise ValueError("Refusing to run: remove 'host' and 'database' from the TEST_DATABASE_URL parameters.")
    if settings.database_url and database_of(test_url) == database_of(settings.database_url):
        raise ValueError("Refusing to run: TEST_DATABASE_URL points at the same database as DATABASE_URL.")
    if "test" not in (make_url(test_url).database or "").lower():
        raise ValueError("Refusing to run: the TEST_DATABASE_URL database name must contain 'test'.")
    return test_url
