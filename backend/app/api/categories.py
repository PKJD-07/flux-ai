from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select, func
from app.api.deps import get_current_user_id, get_db
from app.schemas.category import CategoryCreate, CategoryUpdate, CategoryOut
from app.services.categories import create_category, soft_delete_category, restore_category
from app.models.category import Category

router = APIRouter(prefix="/categories", tags=["categories"])


@router.get("", response_model=list[CategoryOut])
async def list_categories(
    include_deleted: bool = Query(False),
    user_id: str = Depends(get_current_user_id),
    db: AsyncSession = Depends(get_db),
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
    db: AsyncSession = Depends(get_db),
):
    from app.services.categories import create_category
    cat = await create_category(db, user_id, data.name, data.parent_category_id)
    return cat


@router.patch("/{category_id}", response_model=CategoryOut)
async def update_category(
    category_id: str,
    data: CategoryUpdate,
    user_id: str = Depends(get_current_user_id),
    db: AsyncSession = Depends(get_db),
):
    result = await db.execute(select(Category).where(Category.id == category_id, Category.user_id == user_id))
    cat = result.scalar_one_or_none()
    if not cat:
        raise HTTPException(404, "Category not found")
    if data.name is not None:
        cat.name = data.name
    if data.parent_category_id is not None:
        cat.parent_category_id = data.parent_category_id
    await db.flush()
    return cat


@router.delete("/{category_id}", status_code=204)
async def delete_category(
    category_id: str,
    user_id: str = Depends(get_current_user_id),
    db: AsyncSession = Depends(get_db),
):
    from app.services.categories import soft_delete_category
    try:
        await soft_delete_category(db, user_id, category_id)
    except ValueError as e:
        raise HTTPException(400, str(e))


@router.post("/{category_id}/restore", response_model=CategoryOut)
async def restore_category_endpoint(
    category_id: str,
    user_id: str = Depends(get_current_user_id),
    db: AsyncSession = Depends(get_db),
):
    from app.services.categories import restore_category
    cat = await restore_category(db, user_id, category_id)
    return cat