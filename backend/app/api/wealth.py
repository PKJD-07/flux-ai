"""Accounts, transfers and goals."""
from decimal import Decimal

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app import dates
from app.api.deps import get_current_user_id, get_db
from app.models.wealth import Account, Goal, Transfer
from app.schemas.common import UUIDStr
from app.schemas.wealth import (
    AccountCreate,
    AccountUpdate,
    ContributionCreate,
    GoalCreate,
    GoalUpdate,
    TransferCreate,
)
from app.services import wealth


router = APIRouter(tags=["wealth"])


def _as_text(value):
    # Without this FastAPI sends a Decimal as a JSON number
    if isinstance(value, Decimal):
        return str(value)
    if isinstance(value, dict):
        return {k: _as_text(v) for k, v in value.items()}
    if isinstance(value, list):
        return [_as_text(v) for v in value]
    return value


@router.get("/accounts")
async def list_accounts(user_id: str = Depends(get_current_user_id), db: AsyncSession = Depends(get_db, scope="function")):
    return _as_text(await wealth.account_summary(db, user_id))


@router.post("/accounts", status_code=201)
async def create_account(data: AccountCreate, user_id: str = Depends(get_current_user_id), db: AsyncSession = Depends(get_db, scope="function")):
    account = Account(user_id=user_id, **data.model_dump())
    db.add(account)
    await db.flush()
    return {"id": account.id}


@router.patch("/accounts/{account_id}", status_code=204)
async def update_account(account_id: UUIDStr, data: AccountUpdate, user_id: str = Depends(get_current_user_id), db: AsyncSession = Depends(get_db, scope="function")):
    account = await wealth.get_own_account(db, user_id, account_id)
    for name, value in data.model_dump(exclude_unset=True).items():
        setattr(account, name, value)
    await db.flush()


@router.delete("/accounts/{account_id}", status_code=204)
async def delete_account(account_id: UUIDStr, user_id: str = Depends(get_current_user_id), db: AsyncSession = Depends(get_db, scope="function")):
    await wealth.delete_account_row(db, user_id, account_id)


@router.get("/transfers")
async def list_transfers(user_id: str = Depends(get_current_user_id), db: AsyncSession = Depends(get_db, scope="function")):
    rows = (
        await db.execute(
            select(Transfer)
            .where(Transfer.user_id == user_id)
            .order_by(Transfer.date.desc(), Transfer.created_at.desc(), Transfer.id)
        )
    ).scalars()
    return [
        {
            "id": t.id, "from_account_id": t.from_account_id, "to_account_id": t.to_account_id,
            "amount": str(t.amount), "date": t.date.isoformat(), "note": t.note,
        }
        for t in rows
    ]


@router.post("/transfers", status_code=201)
async def create_transfer(data: TransferCreate, user_id: str = Depends(get_current_user_id), db: AsyncSession = Depends(get_db, scope="function")):
    if data.from_account_id == data.to_account_id:
        raise HTTPException(status_code=400, detail="Choose two different accounts")
    await wealth.get_own_account(db, user_id, data.from_account_id)
    await wealth.get_own_account(db, user_id, data.to_account_id)
    transfer = Transfer(user_id=user_id, **data.model_dump())
    db.add(transfer)
    await db.flush()
    return {"id": transfer.id}


@router.delete("/transfers/{transfer_id}", status_code=204)
async def delete_transfer(transfer_id: UUIDStr, user_id: str = Depends(get_current_user_id), db: AsyncSession = Depends(get_db, scope="function")):
    transfer = (
        await db.execute(select(Transfer).where(Transfer.id == transfer_id, Transfer.user_id == user_id))
    ).scalar_one_or_none()
    if transfer is None:
        raise HTTPException(status_code=404, detail="Transfer not found")
    await db.delete(transfer)


@router.get("/goals")
async def list_goals(user_id: str = Depends(get_current_user_id), db: AsyncSession = Depends(get_db, scope="function")):
    goals = await wealth.goal_list(db, user_id)
    return _as_text({
        "goals": goals,
        "total_saved": sum((g["saved"] for g in goals), Decimal("0")),
        "total_target": sum((g["target_amount"] for g in goals), Decimal("0")),
    })


@router.post("/goals", status_code=201)
async def create_goal(data: GoalCreate, user_id: str = Depends(get_current_user_id), db: AsyncSession = Depends(get_db, scope="function")):
    goal = Goal(user_id=user_id, **data.model_dump())
    db.add(goal)
    await db.flush()
    return {"id": goal.id}


@router.patch("/goals/{goal_id}", status_code=204)
async def update_goal(goal_id: UUIDStr, data: GoalUpdate, user_id: str = Depends(get_current_user_id), db: AsyncSession = Depends(get_db, scope="function")):
    goal = await wealth.get_own_goal(db, user_id, goal_id, lock=True)
    changes = data.model_dump(exclude_unset=True)
    saved = changes.pop("saved", None)
    for name, value in changes.items():
        setattr(goal, name, value)
    if saved is not None:
        current = sum((c.amount for c in await wealth.contributions(db, user_id, goal_id)), Decimal("0"))
        if saved != current:
            await wealth.add_contribution(db, user_id, goal, saved - current, dates.today_ist(), "Saved amount edited")
    await db.flush()


@router.delete("/goals/{goal_id}", status_code=204)
async def delete_goal(goal_id: UUIDStr, user_id: str = Depends(get_current_user_id), db: AsyncSession = Depends(get_db, scope="function")):
    await db.delete(await wealth.get_own_goal(db, user_id, goal_id))


@router.get("/goals/{goal_id}/contributions")
async def list_contributions(goal_id: UUIDStr, user_id: str = Depends(get_current_user_id), db: AsyncSession = Depends(get_db, scope="function")):
    await wealth.get_own_goal(db, user_id, goal_id)
    return [
        {"id": c.id, "amount": str(c.amount), "date": c.date.isoformat(), "note": c.note}
        for c in await wealth.contributions(db, user_id, goal_id)
    ]


@router.post("/goals/{goal_id}/contributions", status_code=201)
async def add_contribution(goal_id: UUIDStr, data: ContributionCreate, user_id: str = Depends(get_current_user_id), db: AsyncSession = Depends(get_db, scope="function")):
    goal = await wealth.get_own_goal(db, user_id, goal_id, lock=True)
    await wealth.add_contribution(db, user_id, goal, data.amount, data.date, data.note)
    return {"ok": True}
