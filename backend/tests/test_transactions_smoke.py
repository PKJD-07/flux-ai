import pytest
from decimal import Decimal
from datetime import date
from app.services.transactions import create_transaction, soft_delete_transaction, restore_transaction, list_transactions, TransactionFilters
from app.models.category import Category


async def test_create_soft_delete_restore_transaction(db, seeded_categories):
    food = seeded_categories["Food"]
    user_id = "00000000-0000-0000-0000-000000000001"

    # Create
    tx = await create_transaction(db, user_id, {
        "amount": Decimal("100.00"),
        "type": "expense",
        "category_id": food.id,
        "description": "Lunch",
        "date": date.today(),
        "payment_method": "card",
        "notes": "Test",
    })
    assert tx.id is not None
    assert tx.amount == Decimal("100.00")
    assert tx.deleted_at is None

    # Soft delete
    tx = await soft_delete_transaction(db, user_id, tx.id)
    assert tx.deleted_at is not None

    # List without deleted should not include it
    result = await list_transactions(db, user_id, TransactionFilters())
    assert len(result["rows"]) == 0

    # List with deleted should include it
    result = await list_transactions(db, user_id, TransactionFilters(include_deleted=True))
    assert len(result["rows"]) == 1

    # Restore
    tx = await restore_transaction(db, user_id, tx.id)
    assert tx.deleted_at is None

    # List without deleted should now include it
    result = await list_transactions(db, user_id, TransactionFilters())
    assert len(result["rows"]) == 1


async def test_list_transactions_filters(db, seeded_categories):
    food = seeded_categories["Food"]
    transport = seeded_categories["Transport"]
    user_id = "00000000-0000-0000-0000-000000000001"

    # Create multiple transactions
    await create_transaction(db, user_id, {
        "amount": Decimal("100.00"),
        "type": "expense",
        "category_id": food.id,
        "date": date(2026, 8, 1),
        "payment_method": "card",
    })
    await create_transaction(db, user_id, {
        "amount": Decimal("200.00"),
        "type": "expense",
        "category_id": transport.id,
        "date": date(2026, 8, 15),
        "payment_method": "cash",
    })
    await create_transaction(db, user_id, {
        "amount": Decimal("500.00"),
        "type": "income",
        "category_id": seeded_categories["Salary"].id,
        "date": date(2026, 8, 20),
        "payment_method": "bank",
    })
    await db.flush()

    # Filter by category
    result = await list_transactions(db, user_id, TransactionFilters(category_id=food.id))
    assert len(result["rows"]) == 1

    # Filter by type
    result = await list_transactions(db, user_id, TransactionFilters(type="income"))
    assert len(result["rows"]) == 1

    # Filter by amount range
    result = await list_transactions(db, user_id, TransactionFilters(amount_min=Decimal("150"), amount_max=Decimal("300")))
    assert len(result["rows"]) == 1

    # Filter by date range
    result = await list_transactions(db, user_id, TransactionFilters(date_from=date(2026, 8, 10), date_to=date(2026, 8, 20)))
    assert len(result["rows"]) == 2

    # Sort by amount
    result = await list_transactions(db, user_id, TransactionFilters(sort="amount"))
    assert result["rows"][0].amount == Decimal("500.00")

    # Filter by payment method
    result = await list_transactions(db, user_id, TransactionFilters(payment_method="card"))
    assert len(result["rows"]) == 1