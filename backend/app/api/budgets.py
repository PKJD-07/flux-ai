from decimal import Decimal
from typing import Optional
from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from pydantic import BaseModel, ConfigDict

from app.api.deps import get_current_user_id, get_db
from app.services.budgets import (
    compute_budget_progress,
    upsert_budget,
    soft_delete_budget,
    restore_budget,
)
from app.models.budget import Budget


router = APIRouter(prefix="/budgets", tags=["budgets"])


class BudgetCreate(BaseModel):
    category_id: str
    month: int
    year: int
    monthly_limit: Decimal


class BudgetUpdate(BaseModel):
    monthly_limit: Optional[Decimal] = None


class BudgetOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: str
    category_id: str
    month: int
    year: int
    monthly_limit: Decimal
    deleted_at: Optional[str] = None


class BudgetProgressOut(BaseModel):
    category_id: str
    category_name: str
    monthly_limit: Decimal
    spent: Decimal
    status: str


@router.get("", response_model=list[BudgetProgressOut])
async def get_budgets(
    month: int = Query(..., ge=1, le=12),
    year: int = Query(..., ge=2000, le=2100),
    user_id: str = Depends(get_current_user_id),
    db: AsyncSession = Depends(get_db),
):
    return await compute_budget_progress(db, user_id, month, year)


@router.post("", response_model=BudgetOut, status_code=201)
async def create_budget(
    data: BudgetCreate,
    user_id: str = Depends(get_current_user_id),
    db: AsyncSession = Depends(get_db),
):
    budget = await upsert_budget(db, user_id, data.category_id, data.month, data.year, data.monthly_limit)
    return BudgetOut.model_validate(budget)


@router.get("/{budget_id}", response_model=BudgetOut)
async def get_budget(
    budget_id: str,
    user_id: str = Depends(get_current_user_id),
    db: AsyncSession = Depends(get_db),
):
    budget = (
        await db.execute(
            select(Budget).where(Budget.id == budget_id, Budget.user_id == user_id)
        )
    ).scalar_one_or_none()
    if not budget:
        raise HTTPException(status_code=404, detail="Budget not found")
    return BudgetOut.model_validate(budget)


@router.patch("/{budget_id}", response_model=BudgetOut)
async def update_budget(
    budget_id: str,
    data: BudgetUpdate,
    user_id: str = Depends(get_current_user_id),
    db: AsyncSession = Depends(get_db),
):
    budget = (
        await db.execute(
            select(Budget).where(Budget.id == budget_id, Budget.user_id == user_id)
        )
    ).scalar_one_or_none()
    if not budget:
        raise HTTPException(status_code=404, detail="Budget not found")

    if data.monthly_limit is not None:
        budget.monthly_limit = data.monthly_limit
    budget.deleted_at = None
    await db.flush()
    return BudgetOut.model_validate(budget)


@router.delete("/{budget_id}", status_code=204)
async def delete_budget(
    budget_id: str,
    user_id: str = Depends(get_current_user_id),
    db: AsyncSession = Depends(get_db),
):
    await soft_delete_budget(db, user_id, budget_id)


@router.post("/{budget_id}/restore", response_model=BudgetOut)
async def restore_budget_endpoint(
    budget_id: str,
    user_id: str = Depends(get_current_user_id),
    db: AsyncSession = Depends(get_db),
):
    budget = await restore_budget(db, user_id, budget_id)
    return BudgetOut.model_validate(budget)