from decimal import Decimal
from datetime import date
from typing import Optional
from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.ext.asyncio import AsyncSession
from pydantic import BaseModel

from app.api.deps import get_current_user_id, get_db
from app.schemas.common import UUIDStr
from app.schemas.transaction import TransactionCreate, TransactionUpdate, TransactionOut, TransactionPage
from app.services.categories import get_own_category
from app.services.transactions import (
    create_transaction,
    soft_delete_transaction,
    restore_transaction,
    list_transactions,
    TransactionFilters,
)
from app.services import recurring

router = APIRouter(prefix="/transactions", tags=["transactions"])


class RecurringSeriesOut(BaseModel):
    template: TransactionOut
    instances: list[TransactionOut]


@router.get("", response_model=TransactionPage)
async def get_transactions(
    date_from: Optional[date] = Query(None),
    date_to: Optional[date] = Query(None),
    category_id: Optional[UUIDStr] = Query(None),
    type: Optional[str] = Query(None),
    amount_min: Optional[Decimal] = Query(None),
    amount_max: Optional[Decimal] = Query(None),
    payment_method: Optional[str] = Query(None),
    is_recurring: Optional[bool] = Query(None),
    recurring_only: Optional[bool] = Query(None),
    include_deleted: bool = Query(False),
    sort: str = Query("date"),
    page: int = Query(1, ge=1),
    page_size: int = Query(50, ge=1, le=200),
    user_id: str = Depends(get_current_user_id),
    db: AsyncSession = Depends(get_db),
):
    filters = TransactionFilters(
        date_from=date_from,
        date_to=date_to,
        category_id=category_id,
        type=type,
        amount_min=amount_min,
        amount_max=amount_max,
        payment_method=payment_method,
        is_recurring=is_recurring,
        recurring_only=recurring_only,
        include_deleted=include_deleted,
        sort=sort,
        page=page,
        page_size=page_size,
    )
    result = await list_transactions(db, user_id, filters)
    return {
        "total": result["total"],
        "page": result["page"],
        "page_size": result["page_size"],
        "rows": result["rows"],
    }


@router.get("/recurring-series", response_model=list[RecurringSeriesOut])
async def get_recurring_series(
    user_id: str = Depends(get_current_user_id),
    db: AsyncSession = Depends(get_db),
):
    from sqlalchemy import select
    from app.models.transaction import Transaction

    # Get all templates (recurring_parent_id IS NULL AND recurring_frequency IS NOT NULL)
    templates = (
        await db.execute(
            select(Transaction)
            .where(
                Transaction.user_id == user_id,
                Transaction.recurring_parent_id.is_(None),
                Transaction.recurring_frequency.is_not(None),
                Transaction.deleted_at.is_(None),
            )
            .order_by(Transaction.date.desc())
        )
    ).scalars().all()

    result = []
    for template in templates:
        instances = (
            await db.execute(
                select(Transaction)
                .where(
                    Transaction.recurring_parent_id == template.id,
                    Transaction.user_id == user_id,
                )
                .order_by(Transaction.date.asc())
            )
        ).scalars().all()
        result.append(
            RecurringSeriesOut(
                template=TransactionOut.model_validate(template),
                instances=[TransactionOut.model_validate(i) for i in instances],
            )
        )
    return result


@router.get("/trash", response_model=TransactionPage)
async def get_trash(
    date_from: Optional[date] = Query(None),
    date_to: Optional[date] = Query(None),
    category_id: Optional[UUIDStr] = Query(None),
    type: Optional[str] = Query(None),
    amount_min: Optional[Decimal] = Query(None),
    amount_max: Optional[Decimal] = Query(None),
    payment_method: Optional[str] = Query(None),
    is_recurring: Optional[bool] = Query(None),
    sort: str = Query("date"),
    page: int = Query(1, ge=1),
    page_size: int = Query(50, ge=1, le=200),
    user_id: str = Depends(get_current_user_id),
    db: AsyncSession = Depends(get_db),
):
    filters = TransactionFilters(
        date_from=date_from,
        date_to=date_to,
        category_id=category_id,
        type=type,
        amount_min=amount_min,
        amount_max=amount_max,
        payment_method=payment_method,
        is_recurring=is_recurring,
        recurring_only=False,
        only_deleted=True,
        sort=sort,
        page=page,
        page_size=page_size,
    )
    result = await list_transactions(db, user_id, filters)
    return {
        "total": result["total"],
        "page": result["page"],
        "page_size": result["page_size"],
        "rows": result["rows"],
    }


@router.post("", response_model=TransactionOut, status_code=201)
async def create_transaction_endpoint(
    data: TransactionCreate,
    user_id: str = Depends(get_current_user_id),
    db: AsyncSession = Depends(get_db),
):
    tx = await create_transaction(db, user_id, data.model_dump())
    return TransactionOut.model_validate(tx)


@router.get("/{tx_id}", response_model=TransactionOut)
async def get_transaction(
    tx_id: UUIDStr,
    user_id: str = Depends(get_current_user_id),
    db: AsyncSession = Depends(get_db),
):
    from sqlalchemy import select
    from app.models.transaction import Transaction

    tx = (
        await db.execute(
            select(Transaction).where(Transaction.id == tx_id, Transaction.user_id == user_id)
        )
    ).scalar_one_or_none()
    if not tx:
        raise HTTPException(status_code=404, detail="Transaction not found")
    return TransactionOut.model_validate(tx)


@router.patch("/{tx_id}", response_model=TransactionOut)
async def update_transaction(
    tx_id: UUIDStr,
    data: TransactionUpdate,
    scope: str = Query("this", pattern="^(this|future)$"),
    user_id: str = Depends(get_current_user_id),
    db: AsyncSession = Depends(get_db),
):
    from sqlalchemy import select
    from app.models.transaction import Transaction

    if data.category_id is not None:
        await get_own_category(db, user_id, data.category_id)

    if scope == "future":
        targets = await recurring.apply_scope_to_series(db, user_id, tx_id, "future", "patch")
        if not targets:
            raise HTTPException(status_code=404, detail="Transaction not found")
        for t in targets:
            for field, value in data.model_dump(exclude_unset=True).items():
                setattr(t, field, value)
        await db.flush()
        await db.refresh(targets[0])  # flush expires updated_at
        return TransactionOut.model_validate(targets[0])
    else:
        tx = (
            await db.execute(
                select(Transaction).where(Transaction.id == tx_id, Transaction.user_id == user_id)
            )
        ).scalar_one_or_none()
        if not tx:
            raise HTTPException(status_code=404, detail="Transaction not found")
        for field, value in data.model_dump(exclude_unset=True).items():
            setattr(tx, field, value)
        await db.flush()
        await db.refresh(tx)  # flush expires updated_at
        return TransactionOut.model_validate(tx)


@router.delete("/{tx_id}", status_code=204)
async def delete_transaction(
    tx_id: UUIDStr,
    scope: str = Query("this", pattern="^(this|future)$"),
    user_id: str = Depends(get_current_user_id),
    db: AsyncSession = Depends(get_db),
):
    from sqlalchemy import select
    from app.models.transaction import Transaction

    if scope == "future":
        targets = await recurring.apply_scope_to_series(db, user_id, tx_id, "future", "delete")
        if not targets:
            raise HTTPException(status_code=404, detail="Transaction not found")
    else:
        tx = (
            await db.execute(
                select(Transaction).where(Transaction.id == tx_id, Transaction.user_id == user_id)
            )
        ).scalar_one_or_none()
        if not tx:
            raise HTTPException(status_code=404, detail="Transaction not found")
        await soft_delete_transaction(db, user_id, tx_id)


@router.post("/{tx_id}/restore", response_model=TransactionOut)
async def restore_transaction_endpoint(
    tx_id: UUIDStr,
    user_id: str = Depends(get_current_user_id),
    db: AsyncSession = Depends(get_db),
):
    tx = await restore_transaction(db, user_id, tx_id)
    return TransactionOut.model_validate(tx)