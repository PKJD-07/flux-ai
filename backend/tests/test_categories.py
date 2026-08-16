import pytest
from app.services.categories import soft_delete_category, create_category
from app.models.category import Category


async def test_cannot_delete_default_category(db, seeded_categories):
    food = seeded_categories["Food"]
    with pytest.raises(ValueError):  # 400 mapped in router
        await soft_delete_category(db, "00000000-0000-0000-0000-000000000001", food.id)


async def test_depth_limit_blocks_grandchild(db, seeded_categories):
    transport = seeded_categories["Transport"]
    child = await create_category(db, "00000000-0000-0000-0000-000000000001", "Metro", transport.id)
    with pytest.raises(ValueError):
        await create_category(db, "00000000-0000-0000-0000-000000000001", "Express", child.id)


async def test_delete_cascades_budgets(db, seeded_categories, make_budget):
    food = seeded_categories["Food"]
    b = await make_budget(food.id)
    await soft_delete_category(db, "00000000-0000-0000-0000-000000000001", food.id)
    await db.refresh(b)
    assert b.deleted_at is not None


async def test_create_category(db, seeded_categories):
    cat = await create_category(db, "00000000-0000-0000-0000-000000000001", "Custom Category")
    assert cat.name == "Custom Category"
    assert cat.is_custom is True
    assert cat.parent_category_id is None


async def test_create_subcategory(db, seeded_categories):
    food = seeded_categories["Food"]
    child = await create_category(db, "00000000-0000-0000-0000-000000000001", "Dining Out", food.id)
    assert child.name == "Dining Out"
    assert child.parent_category_id == food.id
    assert child.is_custom is True


async def test_restore_category(db, seeded_categories):
    food = seeded_categories["Food"]
    await soft_delete_category(db, "00000000-0000-0000-0000-000000000001", food.id)
    await db.refresh(food)
    assert food.deleted_at is not None

    await soft_delete_category(db, "00000000-0000-0000-0000-000000000001", food.id)
    await db.refresh(food)
    # Wait, restore function is needed
    from app.services.categories import restore_category
    await restore_category(db, "00000000-0000-0000-0000-000000000001", food.id)
    await db.refresh(food)
    assert food.deleted_at is None