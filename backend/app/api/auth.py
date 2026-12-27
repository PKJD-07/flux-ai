"""Sign in with Google, see who you are, sign out."""
import logging
import time
from collections import defaultdict, deque

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from fastapi.concurrency import run_in_threadpool
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_current_user, get_db
from app.config import get_settings
from app.models.user import User
from app.services.auth import (
    SESSION_COOKIE,
    AgeNotConfirmed,
    create_session_token,
    sign_in,
    verify_google_token,
)

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/auth", tags=["auth"])

SIGN_IN_PER_MINUTE = 10
# In memory: good for one server process, and it starts empty after a restart
sign_in_attempts: dict[str, deque] = defaultdict(deque)


def visitor_address(request: Request) -> str:
    # Live, every request arrives through Vercel and Render, so the connection's own address
    # is theirs. Vercel writes the visitor's address first in this header. Someone calling
    # Render directly can make it up and so get around this limit
    if get_settings().is_production:
        first = request.headers.get("x-forwarded-for", "").split(",")[0].strip()
        if first:
            return first[:45]  # the longest an IP address can be
    return request.client.host if request.client else "unknown"


def limit_sign_in(request: Request):
    now = time.monotonic()
    ip = visitor_address(request)
    # Made-up addresses must not fill the memory. Starting again costs no time, unlike searching
    if len(sign_in_attempts) >= 10_000:
        sign_in_attempts.clear()
    attempts = sign_in_attempts[ip]
    while attempts and attempts[0] <= now - 60:
        attempts.popleft()
    if len(attempts) >= SIGN_IN_PER_MINUTE:
        raise HTTPException(429, "Too many sign-in attempts. Wait a minute and try again.", {"Retry-After": "60"})
    attempts.append(now)


class GoogleSignIn(BaseModel):
    credential: str = Field(min_length=1, max_length=4096)
    confirm_adult: bool = False


class UserOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: str
    name: str
    email: str


@router.post("/google", response_model=UserOut, dependencies=[Depends(limit_sign_in)])
async def google_sign_in(
    data: GoogleSignIn,
    response: Response,
    db: AsyncSession = Depends(get_db, scope="function"),
):
    try:
        # The library is blocking and may fetch Google's keys
        claims = await run_in_threadpool(verify_google_token, data.credential)
    except Exception as e:
        # Only the type: some messages quote the token itself
        logger.warning("Google sign-in rejected: %s", type(e).__name__)
        raise HTTPException(401, "Google sign-in failed. Please try again.")
    try:
        user = await sign_in(db, claims, data.confirm_adult)
    except AgeNotConfirmed:
        raise HTTPException(403, {
            "code": "age_confirmation_required",
            "message": "Please confirm that you are 18 or older.",
        })

    settings = get_settings()
    response.set_cookie(
        SESSION_COOKIE,
        create_session_token(user),
        max_age=settings.jwt_expiration_minutes * 60,
        httponly=True,
        secure=settings.is_production,
        samesite="lax",
    )
    return user


@router.get("/me", response_model=UserOut)
async def me(user: User = Depends(get_current_user)):
    return user


@router.post("/sign-out", status_code=204)
async def sign_out(response: Response, user: User = Depends(get_current_user)):
    user.session_version += 1  # copies of the old cookie stop working too
    response.delete_cookie(SESSION_COOKIE)
