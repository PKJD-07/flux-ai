from decimal import Decimal
from datetime import date
from typing import Optional
from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import select, update, or_
from sqlalchemy.ext.asyncio import AsyncSession
from pydantic import BaseModel, ConfigDict

from app.api.deps import get_current_user_id, get_db
from app.schemas.common import UUIDStr
from app.schemas.transaction import TransactionCreate, TransactionUpdate, TransactionOut, TransactionPage
from app.services.aggregation import has_transactions
from app.services.categories import check_kind, get_active_category, get_own_category
from app.services.transactions import (
    create_transaction,
    soft_delete_transaction,
    restore_transaction,
    delete_transaction_permanently,
    list_transactions,
    TransactionFilters,
)
from app.services import recurring
from app.services.wealth import get_own_account
from app.models.recurring_series import RecurringSeries
from app.models.transaction import Transaction
from app.models.user import User
from app import dates

router = APIRouter(prefix="/transactions", tags=["transactions"])


class RecurringSeriesOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: str
    frequency: str
    start_date: date
    paused: bool
    amount: Decimal
    type: str
    category_id: str
    account_id: str | None
    description: str | None
    payment_method: str | None
    notes: str | None
    upcoming: list[TransactionOut]


async def _get_own_transaction(db: AsyncSession, user_id: str, tx_id: str) -> Transaction:
    tx = (
        await db.execute(
            select(Transaction).where(Transaction.id == tx_id, Transaction.user_id == user_id)
        )
    ).scalar_one_or_none()
    if not tx:
        raise HTTPException(status_code=404, detail="Transaction not found")
    return tx


async def _get_series(db: AsyncSession, user_id: str, tx_id: str) -> RecurringSeries:
    tx = await _get_own_transaction(db, user_id, tx_id)
    series = await recurring.find_series(db, user_id, tx)
    if not series:
        raise HTTPException(status_code=404, detail="Recurring series not found")
    return series


async def _check_category_change(db: AsyncSession, user_id: str, current, changes: dict):
    """Check an edit to the category, type or account of a transaction or series."""
    if changes.get("account_id"):
        await get_own_account(db, user_id, changes["account_id"])
    category_id = changes.get("category_id") or current.category_id
    kind = changes.get("type") or current.type
    if category_id != current.category_id:
        await get_active_category(db, user_id, category_id, kind)
    elif kind != current.type:
        # The same category may be a deleted one, but its kind still has to fit
        check_kind(await get_own_category(db, user_id, category_id), kind)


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
    q: Optional[str] = Query(None, max_length=100),
    sort: str = Query("date"),
    page: int = Query(1, ge=1),
    page_size: int = Query(50, ge=1, le=200),
    user_id: str = Depends(get_current_user_id),
    db: AsyncSession = Depends(get_db, scope="function"),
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
        # Postgres cannot search for a NUL character
        q=q.replace("\0", "").strip() if q else None,
        sort=sort,
        page=page,
        page_size=page_size,
    )
    result = await list_transactions(db, user_id, filters)
    return {**result, "has_any": await has_transactions(db, user_id)}


@router.get("/recurring-series", response_model=list[RecurringSeriesOut])
async def get_recurring_series(
    user_id: str = Depends(get_current_user_id),
    db: AsyncSession = Depends(get_db, scope="function"),
):
    series_list = (
        await db.execute(
            select(RecurringSeries)
            .where(RecurringSeries.user_id == user_id)
            .order_by(RecurringSeries.start_date.desc(), RecurringSeries.template_id)
        )
    ).scalars().all()

    result = []
    for series in series_list:
        upcoming = (
            await db.execute(
                select(Transaction)
                .where(
                    Transaction.user_id == user_id,
                    or_(
                        Transaction.id == series.template_id,
                        Transaction.recurring_parent_id == series.template_id,
                    ),
                    Transaction.date > dates.today_ist(),
                    Transaction.deleted_at.is_(None),
                )
                .order_by(Transaction.date.asc())
            )
        ).scalars().all()
        fields = {name: getattr(series, name) for name in recurring.SERIES_FIELDS}
        result.append(
            RecurringSeriesOut(
                id=series.template_id,
                frequency=series.frequency,
                start_date=series.start_date,
                paused=series.paused,
                upcoming=[TransactionOut.model_validate(t) for t in upcoming],
                **fields,
            )
        )
    return result


@router.post("/recurring/top-up")
async def top_up_recurring(
    user_id: str = Depends(get_current_user_id),
    db: AsyncSession = Depends(get_db, scope="function"),
):
    """Called when the app loads, because a sleeping host may never run the daily job."""
    today = dates.today_ist()
    claimed = await db.execute(
        update(User)
        .where(
            User.id == user_id,
            or_(User.recurring_topped_up_on.is_(None), User.recurring_topped_up_on < today),
        )
        .values(recurring_topped_up_on=today)
    )
    if not claimed.rowcount:
        return {"created": 0}
    return {"created": await recurring.top_up_user(db, user_id)}


@router.post("/{tx_id}/pause", status_code=204)
async def pause_series(
    tx_id: UUIDStr,
    user_id: str = Depends(get_current_user_id),
    db: AsyncSession = Depends(get_db, scope="function"),
):
    await recurring.pause(db, await _get_series(db, user_id, tx_id))


@router.post("/{tx_id}/resume", status_code=204)
async def resume_series(
    tx_id: UUIDStr,
    user_id: str = Depends(get_current_user_id),
    db: AsyncSession = Depends(get_db, scope="function"),
):
    series = await _get_series(db, user_id, tx_id)
    category = await get_own_category(db, user_id, series.category_id)
    if category.deleted_at is not None:
        raise HTTPException(status_code=400, detail="Its category was deleted. Edit the series and choose another first.")
    await recurring.resume(db, series)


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
    db: AsyncSession = Depends(get_db, scope="function"),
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
    return {**result, "has_any": await has_transactions(db, user_id)}


@router.post("", response_model=TransactionOut, status_code=201)
async def create_transaction_endpoint(
    data: TransactionCreate,
    user_id: str = Depends(get_current_user_id),
    db: AsyncSession = Depends(get_db, scope="function"),
):
    tx = await create_transaction(db, user_id, data.model_dump())
    return TransactionOut.model_validate(tx)


@router.get("/{tx_id}", response_model=TransactionOut)
async def get_transaction(
    tx_id: UUIDStr,
    user_id: str = Depends(get_current_user_id),
    db: AsyncSession = Depends(get_db, scope="function"),
):
    return TransactionOut.model_validate(await _get_own_transaction(db, user_id, tx_id))


@router.patch("/{tx_id}", response_model=TransactionOut)
async def update_transaction(
    tx_id: UUIDStr,
    data: TransactionUpdate,
    scope: str = Query("this", pattern="^(this|future)$"),
    user_id: str = Depends(get_current_user_id),
    db: AsyncSession = Depends(get_db, scope="function"),
):
    tx = await _get_own_transaction(db, user_id, tx_id)
    series = await recurring.find_series(db, user_id, tx)
    changes = data.model_dump(exclude_unset=True)

    if scope == "future" and series:
        await _check_category_change(db, user_id, series, changes)
        template_id = series.template_id
        await recurring.update_series(db, series, changes)
        # A new frequency rebuilds the upcoming rows, which may include this one
        row = await db.get(Transaction, tx_id, populate_existing=True)
        if row is None:
            row = await db.get(Transaction, template_id, populate_existing=True)
        return TransactionOut.model_validate(row)

    await _check_category_change(db, user_id, tx, changes)

    # Recurring settings belong to the series, not to one of its rows
    wants_recurring = changes.pop("is_recurring", None)
    frequency = changes.pop("recurring_frequency", None)
    is_generated = tx.recurring_parent_id is not None or tx.occurrence_date is not None
    starts_series = False
    if not is_generated:
        if series and wants_recurring is False:
            await recurring.stop(db, series)
        elif series and frequency:
            await recurring.update_series(db, series, {"recurring_frequency": frequency})
        elif not series and wants_recurring:
            if not frequency:
                raise HTTPException(status_code=422, detail="recurring_frequency is required")
            tx.is_recurring, tx.recurring_frequency = True, frequency
            starts_series = True

    for field, value in changes.items():
        setattr(tx, field, value)
    await db.flush()
    if starts_series:
        await recurring.start_series(db, tx)
    await db.refresh(tx)  # flush expires updated_at
    return TransactionOut.model_validate(tx)


@router.delete("/{tx_id}", status_code=204)
async def delete_transaction(
    tx_id: UUIDStr,
    scope: str = Query("this", pattern="^(this|future)$"),
    user_id: str = Depends(get_current_user_id),
    db: AsyncSession = Depends(get_db, scope="function"),
):
    tx = await _get_own_transaction(db, user_id, tx_id)
    series = await recurring.find_series(db, user_id, tx) if scope == "future" else None
    if series:
        await recurring.stop(db, series, trash_future_first=True)
    elif scope == "future" and (tx.recurring_parent_id or tx.occurrence_date or tx.recurring_frequency):
        return  # the series is already gone (a repeated click): past rows stay
    else:
        await soft_delete_transaction(db, user_id, tx_id)


@router.delete("/{tx_id}/permanent", status_code=204)
async def delete_transaction_permanently_endpoint(
    tx_id: UUIDStr,
    user_id: str = Depends(get_current_user_id),
    db: AsyncSession = Depends(get_db, scope="function"),
):
    await delete_transaction_permanently(db, user_id, tx_id)


@router.post("/{tx_id}/restore", response_model=TransactionOut)
async def restore_transaction_endpoint(
    tx_id: UUIDStr,
    user_id: str = Depends(get_current_user_id),
    db: AsyncSession = Depends(get_db, scope="function"),
):
    tx = await restore_transaction(db, user_id, tx_id)
    return TransactionOut.model_validate(tx)