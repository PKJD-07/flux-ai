from app.config import get_settings
from app.database import get_session
from sqlalchemy.ext.asyncio import AsyncSession
from fastapi import Depends, HTTPException, Header
from typing import Optional
import jwt


async def get_current_user_id(authorization: Optional[str] = Header(None)) -> str:
    settings = get_settings()
    if not authorization:
        # For development, fall back to default user if no auth header
        if settings.jwt_secret == "dev-secret-change-in-production":
            return settings.default_user_id
        raise HTTPException(status_code=401, detail="Authorization header required")

    try:
        scheme, token = authorization.split()
        if scheme.lower() != "bearer":
            raise HTTPException(status_code=401, detail="Invalid authentication scheme")
        payload = jwt.decode(token, settings.jwt_secret, algorithms=[settings.jwt_algorithm])
        user_id: str = payload.get("sub")
        if user_id is None:
            raise HTTPException(status_code=401, detail="Invalid token payload")
        return user_id
    except jwt.PyJWTError:
        raise HTTPException(status_code=401, detail="Invalid or expired token")


async def get_db() -> AsyncSession:
    async for s in get_session():
        yield s