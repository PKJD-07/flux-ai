"""The lessons a user has marked as done."""
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import delete, func, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_current_user_id, get_db
from app.models.learn import LessonDone

router = APIRouter(prefix="/learn", tags=["learn"])

# Far more than there are lessons. It stops one account filling the table
MAX_DONE = 100


class MarkLesson(BaseModel):
    # The lesson's file name. The backend does not keep the list, so new files need no change here
    slug: str = Field(pattern="^[a-z0-9-]{1,60}$")
    done: bool


@router.get("/done", response_model=list[str])
async def list_done(user_id: str = Depends(get_current_user_id), db: AsyncSession = Depends(get_db, scope="function")):
    rows = await db.execute(select(LessonDone.slug).where(LessonDone.user_id == user_id).order_by(LessonDone.slug))
    return list(rows.scalars())


@router.post("/done", status_code=204)
async def mark_done(
    data: MarkLesson,
    user_id: str = Depends(get_current_user_id),
    db: AsyncSession = Depends(get_db, scope="function"),
):
    if not data.done:
        await db.execute(delete(LessonDone).where(LessonDone.user_id == user_id, LessonDone.slug == data.slug))
        return
    count = await db.scalar(select(func.count()).select_from(LessonDone).where(LessonDone.user_id == user_id))
    if count >= MAX_DONE:
        raise HTTPException(status_code=400, detail="Too many lessons are marked as done")
    # Marking twice, even at the same moment, is fine
    await db.execute(insert(LessonDone).values(user_id=user_id, slug=data.slug).on_conflict_do_nothing())
