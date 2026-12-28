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
    get_monthly_totals,
    get_recent_transactions,
    first_transaction_date,
)
from app.services.budgets import compute_budget_progress
from app.services.pages import income_page, expenses_page, cash_flow_page
from app.services.wealth import account_summary, goal_list
from app.schemas.transaction import TransactionOut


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


@router.get("/overview")
async def dashboard_overview(
    month: int = Query(..., ge=1, le=12),
    year: int = Query(..., ge=2000, le=2100),
    user_id: str = Depends(get_current_user_id),
    db: AsyncSession = Depends(get_db, scope="function"),
):
    """Everything the Overview page shows, apart from the AI insight."""
    history = await get_monthly_totals(db, user_id, month, year, 3)
    current = history[-1]
    income, savings = current["income"], current["net"]
    budgets = await compute_budget_progress(db, user_id, month, year)
    recent = await get_recent_transactions(db, user_id, month, year)
    accounts = await account_summary(db, user_id)

    first_date = await first_transaction_date(db, user_id)

    return _money_as_text({
        "has_transactions": first_date is not None,
        "first_date": first_date,
        "income": income,
        "expenses": current["expenses"],
        "savings": savings,
        # A share of income, so there is none without income
        "savings_rate": savings / income if income > 0 else None,
        "cash_flow": history,
        # As of today, whichever month is chosen. None until there is an account
        "net_position": accounts["total"] if accounts["accounts"] else None,
        "account_count": len(accounts["accounts"]),
        "goals": await goal_list(db, user_id),
        "budgets": budgets,
        "budgets_at_risk": sum(b["status"] != "on_track" for b in budgets),
        "recent": [
            {
                **TransactionOut.model_validate(t).model_dump(mode="json"),
                "category_name": t.category.name,
            }
            for t in recent
        ],
    })


@router.get("/income")
async def dashboard_income(
    month: int = Query(..., ge=1, le=12),
    year: int = Query(..., ge=2000, le=2100),
    user_id: str = Depends(get_current_user_id),
    db: AsyncSession = Depends(get_db, scope="function"),
):
    return _money_as_text(await income_page(db, user_id, month, year))


@router.get("/expenses")
async def dashboard_expenses(
    month: int = Query(..., ge=1, le=12),
    year: int = Query(..., ge=2000, le=2100),
    user_id: str = Depends(get_current_user_id),
    db: AsyncSession = Depends(get_db, scope="function"),
):
    return _money_as_text(await expenses_page(db, user_id, month, year))


@router.get("/cash-flow")
async def dashboard_cash_flow(
    month: int = Query(..., ge=1, le=12),
    year: int = Query(..., ge=2000, le=2100),
    user_id: str = Depends(get_current_user_id),
    db: AsyncSession = Depends(get_db, scope="function"),
):
    return _money_as_text(await cash_flow_page(db, user_id, month, year))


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