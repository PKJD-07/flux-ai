"""Download all my data, and delete my account."""
from typing import Literal

from fastapi import APIRouter, Depends, Response
from fastapi.responses import JSONResponse
from pydantic import BaseModel
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_current_user, get_db
from app.models.user import User
from app.services.account import delete_account, export_account
from app.services.auth import SESSION_COOKIE
from app.services.recurring import commit_and_remove_files

router = APIRouter(prefix="/account", tags=["account"])


class DeleteAccount(BaseModel):
    confirm: Literal["DELETE"]


@router.get("/export")
async def export_my_data(
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db, scope="function"),
):
    return JSONResponse(
        await export_account(db, user),
        headers={"Content-Disposition": "attachment; filename=flux-data.json"},
    )


@router.delete("", status_code=204)
async def delete_my_account(
    data: DeleteAccount,
    response: Response,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db, scope="function"),
):
    await commit_and_remove_files(db, await delete_account(db, user.id))
    response.delete_cookie(SESSION_COOKIE)
