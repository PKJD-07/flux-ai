from fastapi import APIRouter, Depends, Query
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_current_user_id, get_db
from app.schemas.ai import AIAskRequest, AIAskResponse
from app.services.ask_flux import ask_flux, suggested_questions
from app.services.insights import get_insights


router = APIRouter(prefix="/ai", tags=["ai"])


@router.post("/ask", response_model=AIAskResponse)
async def ask_flux_endpoint(
    request: AIAskRequest,
    user_id: str = Depends(get_current_user_id),
    db: AsyncSession = Depends(get_db, scope="function"),
):
    return await ask_flux(
        db, user_id, request.question, request.context_month, request.context_year,
        [turn.model_dump() for turn in request.history],
    )


@router.get("/suggestions", response_model=list[str])
async def suggestions_endpoint(
    month: int = Query(..., ge=1, le=12),
    year: int = Query(..., ge=2000, le=2100),
    user_id: str = Depends(get_current_user_id),
    db: AsyncSession = Depends(get_db, scope="function"),
):
    return await suggested_questions(db, user_id, month, year)


@router.get("/insights", response_model=list[dict])
async def get_insights_endpoint(
    month: int = Query(..., ge=1, le=12),
    year: int = Query(..., ge=2000, le=2100),
    user_id: str = Depends(get_current_user_id),
    db: AsyncSession = Depends(get_db, scope="function"),
):
    return await get_insights(db, user_id, month, year)
