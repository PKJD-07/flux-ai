from datetime import datetime, timezone
from fastapi import HTTPException
from sqlalchemy import select, update, func, or_, and_
from app import dates
from app.models.category import Category
from app.models.budget import Budget


class CategoryError(ValueError):
    """A plain message that is safe to show to the user."""


def _now() -> datetime:
    return datetime.now(timezone.utc)


def check_kind(category: Category, kind: str):
    """An income entry takes an income category, and an expense an expense one."""
    if category.kind != kind:
        article = "an income" if kind == "income" else "an expense"
        raise HTTPException(status_code=400, detail=f"Choose {article} category")


async def validate_not_default(category: Category):
    if category.is_default:
        raise CategoryError("Cannot delete a default category")


async def get_own_category(db, user_id, category_id) -> Category:
    cat = (await db.execute(select(Category).where(Category.id == category_id, Category.user_id == user_id))).scalar_one_or_none()
    if cat is None:
        raise HTTPException(status_code=404, detail="Category not found")
    return cat


async def get_active_category(db, user_id, category_id, kind=None) -> Category:
    """For a category being newly chosen: it must be the user's own and not deleted."""
    cat = await get_own_category(db, user_id, category_id)
    if cat.deleted_at is not None:
        raise HTTPException(status_code=404, detail="Category not found")
    if kind is not None:
        check_kind(cat, kind)
    return cat


async def check_name(db, user_id, name, parent_id, category_id=None) -> str:
    """Return the trimmed name, if no other active category under that parent has it."""
    name = name.strip()
    if not 1 <= len(name) <= 100:
        raise CategoryError("Category name must be 1 to 100 characters")
    stmt = select(Category.id).where(
        Category.user_id == user_id,
        func.lower(Category.name) == func.lower(name),
        Category.parent_category_id == parent_id,  # "== None" becomes IS NULL
        Category.deleted_at.is_(None),
    )
    if category_id is not None:
        stmt = stmt.where(Category.id != category_id)
    if (await db.execute(stmt.limit(1))).first():
        raise CategoryError(f"A category called '{name}' already exists here")
    return name


async def validate_parent(db, user_id, parent_id, category_id=None):
    """Check a parent chosen for a new category, or for an existing one (category_id)."""
    parent = (await db.execute(select(Category).where(
        Category.id == parent_id, Category.user_id == user_id, Category.deleted_at.is_(None)
    ))).scalar_one_or_none()
    if parent is None:
        raise HTTPException(status_code=404, detail="Parent category not found")
    if parent.parent_category_id is not None:
        raise CategoryError("Subcategory depth limit exceeded (max 2 levels)")
    if category_id is not None:
        if parent_id == category_id:
            raise CategoryError("A category cannot be its own parent")
        child = (await db.execute(select(Category.id).where(
            Category.parent_category_id == category_id,
            Category.user_id == user_id,
            Category.deleted_at.is_(None),
        ).limit(1))).first()
        if child:
            raise CategoryError("Subcategory depth limit exceeded (max 2 levels)")
    return parent


async def create_category(db, user_id, name, parent_id=None, kind=None):
    if parent_id is not None:
        parent = await validate_parent(db, user_id, parent_id)
        # A subcategory is always the same kind as its parent
        if kind is not None and kind != parent.kind:
            raise CategoryError("A subcategory must be the same kind as its parent")
        kind = parent.kind
    name = await check_name(db, user_id, name, parent_id)
    cat = Category(
        user_id=user_id, name=name, parent_category_id=parent_id, is_custom=True, kind=kind or "expense"
    )
    db.add(cat)
    await db.flush()
    return cat


async def soft_delete_category(db, user_id, category_id):
    """Delete a category and its subcategories. Past transactions and budgets keep them."""
    cat = (await db.execute(select(Category).where(Category.id == category_id, Category.user_id == user_id))).scalar_one_or_none()
    if cat is None:
        raise HTTPException(status_code=404, detail="Category not found")
    await validate_not_default(cat)
    children = (await db.execute(select(Category).where(
        Category.parent_category_id == category_id,
        Category.user_id == user_id,
        Category.deleted_at.is_(None),
    ))).scalars().all()

    now = _now()
    for c in (cat, *children):
        c.deleted_at = now

    # Only this month's and later budgets go, so past reports stay the same
    today = dates.today_ist()
    await db.execute(
        update(Budget)
        .where(
            Budget.user_id == user_id,
            Budget.category_id.in_([c.id for c in (cat, *children)]),
            Budget.deleted_at.is_(None),
            or_(Budget.year > today.year, and_(Budget.year == today.year, Budget.month >= today.month)),
        )
        .values(deleted_at=now)
    )
    await db.flush()
    return [c.id for c in (cat, *children)]


async def restore_category(db, user_id, category_id):
    cat = await get_own_category(db, user_id, category_id)
    if cat.deleted_at is None:
        return cat
    if cat.parent_category_id is not None:
        # A subcategory cannot be active without its parent
        await restore_category(db, user_id, cat.parent_category_id)
        await validate_parent(db, user_id, cat.parent_category_id, cat.id)
    cat.name = await check_name(db, user_id, cat.name, cat.parent_category_id, cat.id)
    cat.deleted_at = None
    await db.flush()
    await db.refresh(cat)
    return cat
