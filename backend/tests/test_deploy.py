"""What only matters once the app is live: the test sign-in, Neon, error reports."""
import asyncio
import json
import os
import ssl
import subprocess
import sys
from pathlib import Path

import asyncpg
import pytest
import sentry_sdk
from sqlalchemy.engine import make_url

from app import database
from app.config import Settings, get_settings
from app.errors import scrub, start_error_tracking

BACKEND_DIR = Path(__file__).resolve().parents[1]
TEST_SIGN_IN = "/api/v1/test/sign-in"


def run(args, **env):
    """A separate Python with its own settings. None removes a variable."""
    merged = {**os.environ, **env}
    merged = {k: v for k, v in merged.items() if v is not None}
    return subprocess.run(
        [sys.executable, *args], cwd=BACKEND_DIR, env=merged, capture_output=True, text=True, timeout=90
    )


# --- The test sign-in cannot exist on the live site ---

async def test_the_normal_app_has_no_test_sign_in(make_client):
    assert (await make_client(user_id=None).get("/test/sign-in")).status_code == 404


def test_the_production_app_has_no_test_sign_in():
    script = f"""
import asyncio, sys, httpx
from app.main import app

async def check():
    async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="https://test") as client:
        print((await client.get("{TEST_SIGN_IN}")).status_code, (await client.get("/health")).status_code)

asyncio.run(check())
print(any(name.split(".")[0] == "tests" for name in sys.modules))
"""
    result = run(
        ["-c", script],
        APP_ENV="production",
        JWT_SECRET="a-production-like-secret-of-enough-length",
        GOOGLE_CLIENT_ID="test-client.apps.googleusercontent.com",
        FRONTEND_ORIGINS="https://flux.example.com",
    )
    assert result.returncode == 0, result.stderr
    assert result.stdout.split() == ["404", "200", "False"]


@pytest.mark.parametrize("env", [
    {"APP_ENV": "production"},
    {"APP_ENV": None},  # unset means production
    {"APP_ENV": "development", "RENDER": "true"},
    {"APP_ENV": "development", "TEST_DATABASE_URL": "postgresql://u:p@db.invalid/flux_dev"},
    {"APP_ENV": "development", "TEST_DATABASE_URL": ""},
], ids=["production", "app-env-unset", "on-render", "not-a-test-database", "no-database"])
def test_the_test_server_refuses_to_start(env):
    result = run(["-m", "tests.e2e_server"], **{"DATABASE_URL": "", **env})
    assert result.returncode != 0
    assert "Refusing" in result.stderr


def test_the_live_app_never_imports_the_tests():
    for path in (BACKEND_DIR / "app").rglob("*.py"):
        source = path.read_text(encoding="utf-8")
        assert "from tests" not in source and "import tests" not in source, path


# --- Neon ---

def test_migrations_skip_the_connection_pooler():
    pooled = make_url("postgresql+asyncpg://u:p@ep-x-pooler.ap-southeast-1.aws.neon.tech/flux")
    assert database.direct_url(pooled).host == "ep-x.ap-southeast-1.aws.neon.tech"


@pytest.mark.parametrize("host, encrypted", [("ep-x.aws.neon.tech", True), ("localhost", False)])
def test_ssl_is_on_except_on_this_machine(monkeypatch, host, encrypted):
    seen = {}
    monkeypatch.setattr(database, "create_async_engine", lambda url, **options: seen.update(options))
    database.make_engine(make_url(f"postgresql+asyncpg://u:p@{host}/flux_test"))
    used = seen["connect_args"]["ssl"]
    assert isinstance(used, ssl.SSLContext) if encrypted else used is False


@pytest.fixture
def connections(monkeypatch):
    """asyncpg.connect fails with each queued error, then succeeds."""
    errors, calls = [], []

    async def connect(*args, **kwargs):
        calls.append(1)
        if errors:
            raise errors.pop(0)
        return "connection"

    async def no_wait(seconds):
        pass

    monkeypatch.setattr(asyncpg, "connect", connect)
    monkeypatch.setattr(asyncio, "sleep", no_wait)
    return errors, calls


async def test_a_sleeping_database_is_tried_again(connections):
    errors, calls = connections
    errors += [ConnectionRefusedError(), TimeoutError()]
    assert await database.connect_when_ready() == "connection"
    assert len(calls) == 3


async def test_connecting_gives_up_after_three_tries(connections):
    errors, calls = connections
    errors += [TimeoutError()] * 5
    with pytest.raises(TimeoutError):
        await database.connect_when_ready()
    assert len(calls) == 3


@pytest.mark.parametrize("error", [asyncpg.InvalidPasswordError("no"), ssl.SSLError("bad certificate")])
async def test_a_wrong_password_or_certificate_fails_at_once(connections, error):
    errors, calls = connections
    errors.append(error)
    with pytest.raises(type(error)):
        await database.connect_when_ready()
    assert len(calls) == 1


# --- The sign-in limit behind Vercel ---

async def test_each_visitor_has_their_own_sign_in_limit(make_client, monkeypatch):
    monkeypatch.setattr(get_settings(), "app_env", "production")
    client = make_client(user_id=None)

    async def attempt(address):
        headers = {"X-Forwarded-For": f"{address}, 10.0.0.1"}
        return (await client.post("/auth/google", json={"credential": "x"}, headers=headers)).status_code

    assert [await attempt("203.0.113.1") for _ in range(11)][-1] == 429
    assert await attempt("203.0.113.2") != 429


# --- Error reports ---

PRIVATE = ("4521.75", "Dr Mehta clinic", "can I afford a car", "asha@example.com")


@pytest.fixture
def sent():
    """Everything that would leave the server for Sentry."""
    reports = []

    class Capture(sentry_sdk.transport.Transport):
        def capture_envelope(self, envelope):
            reports.extend(item.payload.json for item in envelope.items)

    settings = Settings(sentry_dsn="https://key@o0.ingest.sentry.io/1")
    start_error_tracking(settings, transport=Capture())
    yield reports
    sentry_sdk.get_global_scope().set_client(None)


async def test_an_error_report_holds_nothing_personal(client, sent, monkeypatch):
    async def explode(db, user_id, question, *args):
        amount, description, email = PRIVATE[0], PRIVATE[1], PRIVATE[3]  # local variables
        raise ValueError(f"{question} {amount} {description} {email}")

    monkeypatch.setattr("app.api.ai.ask_flux", explode)
    question = " ".join(PRIVATE)
    res = await client.post(
        "/ai/ask",
        params={"q": question},
        json={"question": question, "context_month": 8, "context_year": 2026},
    )
    assert res.status_code == 500
    sentry_sdk.flush()

    assert len(sent) == 1
    text = json.dumps(sent[0])
    for private in PRIVATE:
        assert private not in text
    # Still useful: what went wrong and where
    error = sent[0]["exception"]["values"][-1]
    assert error["type"] == "ValueError"
    assert error["stacktrace"]["frames"][-1]["function"] == "explode"
    assert sent[0]["tags"]["request_id"] == res.json()["request_id"]
    assert sent[0]["tags"]["route"].endswith("/ai/ask")


def test_plain_messages_are_never_sent():
    assert scrub({"message": "spent 4521.75", "level": "error"}) is None
