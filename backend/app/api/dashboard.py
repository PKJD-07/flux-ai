from decimal import Decimal

from fastapi import APIRouter, Depends, Query
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_current_user_id, get_db
from app.services.aggregation import (
    get_monthly_summary,
    get_spending_by_category,
    get_spending_trend,
    compare_months,
    get_spending_by_top_category,
)
from app.services.budgets import compute_budget_progress


router = APIRouter(prefix="/dashboard", tags=["dashboard"])


def _money_as_text(value):
    # Without this FastAPI sends a Decimal as a JSON number
    if isinstance(value, Decimal):
        return str(value)
    if isinstance(value, dict):
        return {k: _money_as_text(v) for k, v in value.items()}
    if isinstance(value, list):
        return [_money_as_text(v) for v in value]
    return value


@router.get("/summary")
async def dashboard_summary(
    month: int = Query(..., ge=1, le=12),
    year: int = Query(..., ge=2000, le=2100),
    user_id: str = Depends(get_current_user_id),
    db: AsyncSession = Depends(get_db, scope="function"),
):
    return _money_as_text(await get_monthly_summary(db, user_id, month, year))


@router.get("/spending-by-category")
async def dashboard_spending_by_category(
    month: int = Query(..., ge=1, le=12),
    year: int = Query(..., ge=2000, le=2100),
    user_id: str = Depends(get_current_user_id),
    db: AsyncSession = Depends(get_db, scope="function"),
):
    return _money_as_text(await get_spending_by_category(db, user_id, month, year))


@router.get("/spending-trend")
async def dashboard_spending_trend(
    months: int = Query(12, ge=1, le=36),
    user_id: str = Depends(get_current_user_id),
    db: AsyncSession = Depends(get_db, scope="function"),
):
    return _money_as_text(await get_spending_trend(db, user_id, months))


@router.get("/compare")
async def dashboard_compare_months(
    month1: int = Query(..., ge=1, le=12, alias="month1"),
    year1: int = Query(..., ge=2000, le=2100, alias="year1"),
    month2: int = Query(..., ge=1, le=12, alias="month2"),
    year2: int = Query(..., ge=2000, le=2100, alias="year2"),
    user_id: str = Depends(get_current_user_id),
    db: AsyncSession = Depends(get_db, scope="function"),
):
    return _money_as_text(await compare_months(db, user_id, month1, year1, month2, year2))


@router.get("/budget-progress")
async def dashboard_budget_progress(
    month: int = Query(..., ge=1, le=12),
    year: int = Query(..., ge=2000, le=2100),
    user_id: str = Depends(get_current_user_id),
    db: AsyncSession = Depends(get_db, scope="function"),
):
    return _money_as_text(await compute_budget_progress(db, user_id, month, year))


@router.get("/spending-by-top-category")
async def dashboard_spending_by_top_category(
    month: int = Query(..., ge=1, le=12),
    year: int = Query(..., ge=2000, le=2100),
    user_id: str = Depends(get_current_user_id),
    db: AsyncSession = Depends(get_db, scope="function"),
):
    return _money_as_text(await get_spending_by_top_category(db, user_id, month, year))