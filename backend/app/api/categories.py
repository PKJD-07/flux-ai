from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, func
from app.api.deps import get_current_user_id, get_db
from app.schemas.category import CategoryCreate, CategoryUpdate, CategoryOut
from app.schemas.common import UUIDStr
from app.services.categories import (
    create_category,
    soft_delete_category,
    restore_category,
    get_own_category,
    validate_parent,
    check_name,
    CategoryError,
)
from app.models.category import Category
from app.services import recurring

router = APIRouter(prefix="/categories", tags=["categories"])


@router.get("", response_model=list[CategoryOut])
async def list_categories(
    include_deleted: bool = Query(False),
    user_id: str = Depends(get_current_user_id),
    db: AsyncSession = Depends(get_db, scope="function"),
):
    stmt = select(Category).where(Category.user_id == user_id)
    if not include_deleted:
        stmt = stmt.where(Category.deleted_at.is_(None))
    stmt = stmt.order_by(Category.name)
    result = await db.execute(stmt)
    return result.scalars().all()


@router.post("", response_model=CategoryOut, status_code=201)
async def create_category_endpoint(
    data: CategoryCreate,
    user_id: str = Depends(get_current_user_id),
    db: AsyncSession = Depends(get_db, scope="function"),
):
    try:
        cat = await create_category(db, user_id, data.name, data.parent_category_id, data.kind)
    except CategoryError as e:
        raise HTTPException(400, str(e))
    return cat


@router.patch("/{category_id}", response_model=CategoryOut)
async def update_category(
    category_id: UUIDStr,
    data: CategoryUpdate,
    user_id: str = Depends(get_current_user_id),
    db: AsyncSession = Depends(get_db, scope="function"),
):
    cat = await get_own_category(db, user_id, category_id)
    name = cat.name if data.name is None else data.name
    parent_id = cat.parent_category_id
    # A null sent on purpose moves the category back to top level
    if "parent_category_id" in data.model_fields_set:
        parent_id = data.parent_category_id
    try:
        if parent_id is not None and parent_id != cat.parent_category_id:
            parent = await validate_parent(db, user_id, parent_id, category_id)
            if parent.kind != cat.kind:
                raise CategoryError("A subcategory must be the same kind as its parent")
        if (name, parent_id) != (cat.name, cat.parent_category_id):
            name = await check_name(db, user_id, name, parent_id, category_id)
    except CategoryError as e:
        raise HTTPException(400, str(e))
    cat.name, cat.parent_category_id = name, parent_id
    await db.flush()
    await db.refresh(cat)  # flush expires updated_at
    return cat


@router.delete("/{category_id}", status_code=204)
async def delete_category(
    category_id: UUIDStr,
    user_id: str = Depends(get_current_user_id),
    db: AsyncSession = Depends(get_db, scope="function"),
):
    try:
        deleted_ids = await soft_delete_category(db, user_id, category_id)
    except CategoryError as e:
        raise HTTPException(400, str(e))
    await recurring.pause_for_categories(db, user_id, deleted_ids)


@router.post("/{category_id}/restore", response_model=CategoryOut)
async def restore_category_endpoint(
    category_id: UUIDStr,
    user_id: str = Depends(get_current_user_id),
    db: AsyncSession = Depends(get_db, scope="function"),
):
    try:
        return await restore_category(db, user_id, category_id)
    except CategoryError as e:
        raise HTTPException(400, str(e))