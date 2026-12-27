"""Google sign-in, sessions and the categories every new user starts with."""
from datetime import datetime, timedelta, timezone

import jwt
from google.auth.transport import requests as google_requests
from google.oauth2 import id_token
from sqlalchemy import select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import get_settings
from app.models.category import Category
from app.models.user import User

SESSION_COOKIE = "flux_session"
# The sample-data user. A real Google "sub" is all digits, so this is never a real person
DEMO_SUB = "demo"

EXPENSE_CATEGORIES = (
    "Food", "Transport", "Shopping", "Entertainment", "Bills", "Housing",
    "Education", "Health", "Travel", "Subscriptions", "Personal", "Other",
)
INCOME_CATEGORIES = ("Salary", "Freelance", "Allowance", "Other income")


class AgeNotConfirmed(Exception):
    pass


def verify_google_token(credential: str) -> dict:
    """Checks signature, audience, issuer, expiry and email_verified. Raises if any fails."""
    client_id = get_settings().google_client_id
    if not client_id:
        # Without an audience the library would accept a token made for any app
        raise ValueError("GOOGLE_CLIENT_ID is not set")
    claims = id_token.verify_oauth2_token(
        credential, google_requests.Request(), client_id, clock_skew_in_seconds=10
    )
    if claims.get("email_verified") is not True:
        raise ValueError("Email is not verified")
    return claims


def create_session_token(user: User) -> str:
    settings = get_settings()
    expires = datetime.now(timezone.utc) + timedelta(minutes=settings.jwt_expiration_minutes)
    return jwt.encode(
        {"sub": user.id, "ver": user.session_version, "exp": expires},
        settings.jwt_secret,
        algorithm=settings.jwt_algorithm,
    )


def read_session_token(token: str) -> dict | None:
    settings = get_settings()
    try:
        return jwt.decode(
            token,
            settings.jwt_secret,
            algorithms=[settings.jwt_algorithm],
            options={"require": ["sub", "ver", "exp"]},
        )
    except jwt.PyJWTError:
        return None


def add_default_categories(db: AsyncSession, user_id: str):
    for kind, names in (("expense", EXPENSE_CATEGORIES), ("income", INCOME_CATEGORIES)):
        for name in names:
            db.add(Category(user_id=user_id, name=name, kind=kind, is_default=True, is_custom=False))


async def sign_in(db: AsyncSession, claims: dict, confirm_adult: bool) -> User:
    """Find the user by Google's "sub", or create them on their first sign-in."""
    sub = claims["sub"]
    email = claims["email"][:255]
    name = (claims.get("name") or email.split("@")[0])[:100]

    find = select(User).where(User.google_sub == sub)
    user = (await db.execute(find)).scalar_one_or_none()
    if user is None:
        if not confirm_adult:
            raise AgeNotConfirmed
        # Two first sign-ins at once: only the one that inserts adds the categories
        new_id = (await db.execute(
            insert(User)
            .values(google_sub=sub, email=email, name=name, age_confirmed_at=datetime.now(timezone.utc))
            .on_conflict_do_nothing(index_elements=[User.google_sub])
            .returning(User.id)
        )).scalar_one_or_none()
        if new_id:
            add_default_categories(db, new_id)
        user = (await db.execute(find)).scalar_one()

    user.email, user.name = email, name
    await db.flush()
    return user
