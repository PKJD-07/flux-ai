from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_current_user_id, get_db
from app.schemas.ai import AIAskRequest, AIAskResponse
from app.services.ai_client import ask_flux, get_insights


router = APIRouter(prefix="/ai", tags=["ai"])


@router.post("/ask", response_model=AIAskResponse)
async def ask_flux_endpoint(
    request: AIAskRequest,
    user_id: str = Depends(get_current_user_id),
    db: AsyncSession = Depends(get_db, scope="function"),
):
    try:
        answer = await ask_flux(
            db, user_id, request.question, request.context_month, request.context_year
        )
        return AIAskResponse(answer=answer)
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@router.get("/insights", response_model=list[dict])
async def get_insights_endpoint(
    month: int = Query(..., ge=1, le=12),
    year: int = Query(..., ge=2000, le=2100),
    user_id: str = Depends(get_current_user_id),
    db: AsyncSession = Depends(get_db, scope="function"),
):
    try:
        insights = await get_insights(db, user_id, month, year)
        return insights
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))