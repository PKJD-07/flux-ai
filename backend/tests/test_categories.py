from datetime import date

import pytest
from app.services.categories import soft_delete_category, restore_category, create_category

USER_ID = "00000000-0000-0000-0000-000000000001"


async def test_cannot_delete_default_category(db, seeded_categories):
    food = seeded_categories["Food"]
    with pytest.raises(ValueError):  # 400 mapped in router
        await soft_delete_category(db, USER_ID, food.id)


async def test_depth_limit_blocks_grandchild(db, seeded_categories):
    transport = seeded_categories["Transport"]
    child = await create_category(db, USER_ID, "Metro", transport.id)
    with pytest.raises(ValueError):
        await create_category(db, USER_ID, "Express", child.id)


async def test_delete_cascades_budgets(db, make_budget, set_today):
    set_today(date(2026, 8, 15))  # the budget below is for the current month
    pets = await create_category(db, USER_ID, "Pets")
    b = await make_budget(pets.id)
    await soft_delete_category(db, USER_ID, pets.id)
    await db.refresh(b)
    assert b.deleted_at is not None


async def test_create_category(db):
    cat = await create_category(db, USER_ID, "Custom Category")
    assert cat.name == "Custom Category"
    assert cat.is_custom is True
    assert cat.parent_category_id is None


async def test_create_subcategory(db, seeded_categories):
    food = seeded_categories["Food"]
    child = await create_category(db, USER_ID, "Dining Out", food.id)
    assert child.name == "Dining Out"
    assert child.parent_category_id == food.id
    assert child.is_custom is True


async def test_restore_category(db):
    pets = await create_category(db, USER_ID, "Pets")
    await soft_delete_category(db, USER_ID, pets.id)
    await db.refresh(pets)
    assert pets.deleted_at is not None

    await restore_category(db, USER_ID, pets.id)
    assert pets.deleted_at is None
