"""Sign-in, sessions and request protection: real app, real Google verification code.

Tokens are signed with a key made here, and only the download of Google's public
keys is replaced, so signature, audience, issuer and expiry are really checked.
"""
import time
from datetime import datetime, timedelta, timezone

import jwt
import pytest
from cryptography import x509
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import rsa
from cryptography.x509.oid import NameOID
from google.auth import crypt
from google.auth import jwt as google_jwt
from sqlalchemy import func, select

from app.config import DEFAULT_SECRET, Settings, check_production, get_settings
from app.database import SessionLocal
from app.models.user import User

USER_ID = "00000000-0000-0000-0000-000000000001"  # the seeded test user
CLIENT_ID = "test-client.apps.googleusercontent.com"


def make_key():
    key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
    name = x509.Name([x509.NameAttribute(NameOID.COMMON_NAME, "test")])
    now = datetime.now(timezone.utc)
    cert = (
        x509.CertificateBuilder()
        .subject_name(name)
        .issuer_name(name)
        .public_key(key.public_key())
        .serial_number(x509.random_serial_number())
        .not_valid_before(now - timedelta(days=1))
        .not_valid_after(now + timedelta(days=1))
        .sign(key, hashes.SHA256())
    )
    private = key.private_bytes(
        serialization.Encoding.PEM, serialization.PrivateFormat.PKCS8, serialization.NoEncryption()
    )
    return private, cert.public_bytes(serialization.Encoding.PEM).decode()


GOOGLE_KEY, GOOGLE_CERT = make_key()
OTHER_KEY, _ = make_key()


@pytest.fixture(autouse=True)
def google_keys(monkeypatch):
    monkeypatch.setattr("google.oauth2.id_token._fetch_certs", lambda request, url: {"test": GOOGLE_CERT})


def google_token(key=GOOGLE_KEY, **claims):
    now = int(time.time())
    payload = {
        "iss": "https://accounts.google.com",
        "aud": CLIENT_ID,
        "sub": "1001",
        "email": "asha@example.com",
        "email_verified": True,
        "name": "Asha",
        "iat": now,
        "exp": now + 3600,
        **claims,
    }
    signer = crypt.RSASigner.from_string(key, key_id="test")
    return google_jwt.encode(signer, payload).decode()


async def sign_in(client, confirm_adult=True, key=GOOGLE_KEY, **claims):
    body = {"credential": google_token(key, **claims), "confirm_adult": confirm_adult}
    return await client.post("/auth/google", json=body)


async def user_count():
    async with SessionLocal() as db:
        return await db.scalar(select(func.count()).select_from(User).where(User.google_sub.is_not(None)))


async def test_first_sign_in_creates_the_user_and_categories(make_client):
    client = make_client(user_id=None)
    res = await sign_in(client)
    assert res.status_code == 200, res.text
    assert (res.json()["name"], res.json()["email"]) == ("Asha", "asha@example.com")
    cookie = res.headers["set-cookie"].lower()
    assert "httponly" in cookie and "samesite=lax" in cookie and "secure" not in cookie

    assert (await client.get("/auth/me")).json()["id"] == res.json()["id"]
    categories = (await client.get("/categories")).json()
    assert {c["name"] for c in categories if c["kind"] == "expense"} == {
        "Food", "Transport", "Shopping", "Entertainment", "Bills", "Housing",
        "Education", "Health", "Travel", "Subscriptions", "Personal", "Other",
    }
    assert {c["name"] for c in categories if c["kind"] == "income"} == {
        "Salary", "Freelance", "Allowance", "Other income",
    }


async def test_the_google_sub_identifies_the_user_not_the_email(make_client):
    client = make_client(user_id=None)
    first = (await sign_in(client)).json()
    # Same person, new email: no confirmation needed the second time
    again = (await sign_in(client, confirm_adult=False, email="new@example.com")).json()
    assert (again["id"], again["email"]) == (first["id"], "new@example.com")
    assert len((await client.get("/categories")).json()) == 16

    # Another Google account with the first person's old email is someone else
    other = (await sign_in(client, sub="2002")).json()
    assert other["id"] != first["id"]


async def test_a_new_user_must_confirm_their_age(make_client):
    client = make_client(user_id=None)
    res = await sign_in(client, confirm_adult=False)
    assert res.status_code == 403
    assert res.json()["detail"]["code"] == "age_confirmation_required"
    assert "set-cookie" not in res.headers
    assert await user_count() == 0


@pytest.mark.parametrize("claims", [
    {"exp": int(time.time()) - 600, "iat": int(time.time()) - 4000},
    {"aud": "someone-elses-app.apps.googleusercontent.com"},
    {"email_verified": False},
    {"iss": "https://evil.example.com"},
    {"key": OTHER_KEY},
], ids=["expired", "wrong-audience", "unverified-email", "wrong-issuer", "bad-signature"])
async def test_bad_google_tokens_are_rejected(make_client, claims):
    res = await sign_in(make_client(user_id=None), **claims)
    assert res.status_code == 401, res.text
    assert res.json()["detail"] == "Google sign-in failed. Please try again."
    assert "set-cookie" not in res.headers
    assert await user_count() == 0


async def test_sign_out_also_kills_a_copied_cookie(client, make_client):
    copy = make_client()
    res = await client.post("/auth/sign-out")
    assert res.status_code == 204, res.text
    assert 'flux_session=""' in res.headers["set-cookie"]
    assert (await copy.get("/auth/me")).status_code == 401


async def test_forged_and_expired_sessions_are_rejected(make_client):
    secret = get_settings().jwt_secret
    soon = datetime.now(timezone.utc) + timedelta(hours=1)
    past = datetime.now(timezone.utc) - timedelta(hours=1)
    for token in (
        jwt.encode({"sub": USER_ID, "ver": 0, "exp": soon}, DEFAULT_SECRET, algorithm="HS256"),
        jwt.encode({"sub": USER_ID, "ver": 0, "exp": past}, secret, algorithm="HS256"),
        jwt.encode({"sub": USER_ID, "exp": soon}, secret, algorithm="HS256"),
        "not-a-token",
    ):
        client = make_client(user_id=None)
        client.cookies.set("flux_session", token)
        assert (await client.get("/auth/me")).status_code == 401
        # The old bearer header is no longer a way in
        res = await client.get("/categories", headers={"Authorization": f"Bearer {token}"})
        assert res.status_code == 401


async def test_changes_from_another_website_are_rejected(make_client):
    for origin in ("https://evil.example.com", "null", None):
        client = make_client(origin=origin)
        res = await client.post("/categories", json={"name": "Pets"})
        assert res.status_code == 403, origin
        assert (await client.delete("/account")).status_code == 403
        assert (await client.get("/categories")).status_code == 200  # reading changes nothing
    assert "Pets" not in [c["name"] for c in (await make_client().get("/categories")).json()]


async def test_sign_in_is_limited_to_10_a_minute(make_client):
    client = make_client(user_id=None)
    for _ in range(10):
        assert (await client.post("/auth/google", json={"credential": "x"})).status_code == 401
    res = await client.post("/auth/google", json={"credential": "x"})
    assert res.status_code == 429
    assert res.headers["retry-after"] == "60"


async def test_production_uses_secure_cookies_and_hsts(make_client, monkeypatch):
    monkeypatch.setattr(get_settings(), "app_env", "production")
    res = await sign_in(make_client(user_id=None))
    assert "secure" in res.headers["set-cookie"].lower()
    assert "max-age" in res.headers["strict-transport-security"]


async def test_security_headers(client):
    res = await client.get("/categories")
    assert res.headers["x-content-type-options"] == "nosniff"
    assert res.headers["x-frame-options"] == "DENY"
    assert res.headers["cache-control"] == "no-store"
    assert "default-src 'none'" in res.headers["content-security-policy"]


async def test_errors_never_show_the_exception(client, monkeypatch, caplog):
    async def boom(*args):
        raise RuntimeError("password=hunter2 at db-host")

    monkeypatch.setattr("app.api.dashboard.get_monthly_summary", boom)
    res = await client.get("/dashboard/summary?month=8&year=2026")
    assert res.status_code == 500
    assert "hunter2" not in res.text
    assert res.json()["request_id"] in res.json()["detail"]
    assert res.json()["request_id"] in caplog.text and "hunter2" in caplog.text


@pytest.mark.parametrize("secret", [DEFAULT_SECRET, "too-short", ""])
def test_production_refuses_a_weak_secret(secret):
    settings = Settings(app_env="production", jwt_secret=secret, google_client_id=CLIENT_ID)
    with pytest.raises(RuntimeError, match="JWT_SECRET"):
        check_production(settings)


def test_production_start_up_checks():
    good = "x" * 32
    with pytest.raises(RuntimeError, match="GOOGLE_CLIENT_ID"):
        check_production(Settings(app_env="production", jwt_secret=good, google_client_id=""))
    ready = {"app_env": "production", "jwt_secret": good, "google_client_id": CLIENT_ID}
    for origins in ("http://localhost:5173", "http://flux.example.com", ""):
        with pytest.raises(RuntimeError, match="FRONTEND_ORIGINS"):
            check_production(Settings(**ready, frontend_origins=origins))
    check_production(Settings(**ready, frontend_origins="https://flux.example.com"))
    check_production(Settings(app_env="development", jwt_secret=DEFAULT_SECRET))
    assert Settings(app_env="prod").is_production  # anything unknown counts as production
