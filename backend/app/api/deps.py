from fastapi import Depends, HTTPException, Request
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_session
from app.models.user import User
from app.services.auth import SESSION_COOKIE, read_session_token


async def get_db() -> AsyncSession:
    async for s in get_session():
        yield s


async def get_current_user(
    request: Request, db: AsyncSession = Depends(get_db, scope="function")
) -> User:
    token = request.cookies.get(SESSION_COOKIE)
    claims = read_session_token(token) if token else None
    user = await db.get(User, claims["sub"]) if claims else None
    # A deleted account or a sign-out makes older cookies useless
    if user is None or user.session_version != claims["ver"]:
        raise HTTPException(status_code=401, detail="Please sign in")
    return user


async def get_current_user_id(user: User = Depends(get_current_user)) -> str:
    return user.id
