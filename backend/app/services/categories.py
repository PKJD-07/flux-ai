from datetime import datetime, timezone
from sqlalchemy import select, update
from app.models.category import Category
from app.models.budget import Budget


def _now() -> datetime:
    return datetime.now(timezone.utc)


async def validate_not_default(category: Category):
    if category.is_default:
        raise ValueError("Cannot delete a default category")


async def create_category(db, user_id, name, parent_id=None):
    if parent_id is not None:
        parent = (await db.execute(select(Category).where(Category.id == parent_id))).scalar_one_or_none()
        if parent is None:
            raise ValueError("Parent category not found")
        if parent.parent_category_id is not None:
            raise ValueError("Subcategory depth limit exceeded (max 2 levels)")
    cat = Category(user_id=user_id, name=name, parent_category_id=parent_id, is_custom=True)
    db.add(cat)
    await db.flush()
    return cat


async def soft_delete_category(db, user_id, category_id):
    cat = (await db.execute(select(Category).where(Category.id == category_id, Category.user_id == user_id))).scalar_one_or_none()
    if cat is None:
        raise ValueError("Category not found")
    await validate_not_default(cat)
    cat.deleted_at = _now()
    await db.execute(
        update(Budget).where(Budget.category_id == category_id, Budget.user_id == user_id).values(deleted_at=_now())
    )
    await db.flush()


async def restore_category(db, user_id, category_id):
    cat = (await db.execute(select(Category).where(Category.id == category_id, Category.user_id == user_id))).scalar_one_or_none()
    if cat is None:
        raise ValueError("Category not found")
    cat.deleted_at = None
    await db.flush()