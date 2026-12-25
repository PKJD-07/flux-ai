"""API tests: real app, real test database, no mocks."""
import json
from datetime import datetime, timedelta, timezone

import httpx
import pytest_asyncio
from sqlalchemy import text

from app.main import app

MISSING_ID = "11111111-1111-1111-1111-111111111111"


@pytest_asyncio.fixture
async def client(db_engine):
    transport = httpx.ASGITransport(app=app)
    async with httpx.AsyncClient(transport=transport, base_url="http://test/api/v1") as c:
        yield c


async def category_id(client, name):
    res = await client.get("/categories")
    assert res.status_code == 200, res.text
    return next(c["id"] for c in res.json() if c["name"] == name)


async def add_transaction(client, cat_id, **extra):
    body = {"amount": "250.50", "type": "expense", "category_id": cat_id,
            "description": "Lunch", "date": "2026-08-10", **extra}
    res = await client.post("/transactions", json=body)
    assert res.status_code == 201, res.text
    return res.json()


async def test_transaction_create_list_edit_delete_restore(client):
    food = await category_id(client, "Food")
    travel = await category_id(client, "Travel")
    tx = await add_transaction(client, food, recurring_frequency="monthly")
    assert tx["recurring_frequency"] is None  # not recurring, so not kept

    page = (await client.get("/transactions")).json()
    assert page["total"] == 1
    assert page["rows"][0]["amount"] == "250.5000"

    res = await client.patch(f"/transactions/{tx['id']}", json={
        "amount": "300.00", "date": "2026-08-12", "category_id": travel,
    })
    assert res.status_code == 200, res.text
    assert res.json()["date"] == "2026-08-12"
    assert res.json()["category_id"] == travel

    assert (await client.delete(f"/transactions/{tx['id']}")).status_code == 204
    assert (await client.get("/transactions")).json()["total"] == 0
    assert (await client.get("/transactions/trash")).json()["rows"][0]["id"] == tx["id"]

    res = await client.post(f"/transactions/{tx['id']}/restore")
    assert res.status_code == 200, res.text
    assert res.json()["deleted_at"] is None
    assert (await client.get("/transactions")).json()["total"] == 1
    assert (await client.get("/transactions/trash")).json()["total"] == 0


async def test_category_subcategory_and_budget(client):
    res = await client.post("/categories", json={"name": "Pets"})
    assert res.status_code == 201, res.text
    pets = res.json()["id"]

    res = await client.post("/categories", json={"name": "Vet", "parent_category_id": pets})
    assert res.status_code == 201, res.text
    vet = res.json()["id"]
    assert res.json()["parent_category_id"] == pets

    # A category with children cannot itself become a child
    food = await category_id(client, "Food")
    res = await client.patch(f"/categories/{pets}", json={"parent_category_id": food})
    assert res.status_code == 400

    # An explicit null moves it back to top level
    res = await client.patch(f"/categories/{vet}", json={"name": "Vet", "parent_category_id": None})
    assert res.status_code == 200, res.text
    assert res.json()["parent_category_id"] is None

    assert (await client.delete(f"/categories/{vet}")).status_code == 204
    res = await client.post(f"/categories/{vet}/restore")
    assert res.status_code == 200, res.text

    body = {"category_id": pets, "monthly_limit": "1000", "month": 8, "year": 2026}
    res = await client.post("/budgets", json=body)
    assert res.status_code == 201, res.text
    budget = res.json()["id"]

    # Saving the same budget again updates it
    res = await client.post("/budgets", json={**body, "monthly_limit": "1500"})
    assert res.status_code == 201, res.text

    res = await client.patch(f"/budgets/{budget}", json={"monthly_limit": "2000"})
    assert res.status_code == 200, res.text
    assert (await client.get("/budgets?month=8&year=2026")).json()[0]["id"] == budget

    assert (await client.delete(f"/budgets/{budget}")).status_code == 204
    res = await client.post(f"/budgets/{budget}/restore")
    assert res.status_code == 200, res.text


async def test_bad_input(client):
    food = await category_id(client, "Food")
    tx = await add_transaction(client, food)
    base = {"amount": "1", "type": "expense", "date": "2026-08-10"}

    assert (await client.get("/transactions/abc")).status_code == 422
    assert (await client.delete("/categories/abc")).status_code == 422
    assert (await client.post("/transactions", json={**base, "category_id": "abc"})).status_code == 422
    assert (await client.post("/transactions", json={**base, "category_id": MISSING_ID})).status_code == 404

    for field in ("amount", "type", "category_id", "date", "is_recurring"):
        res = await client.patch(f"/transactions/{tx['id']}", json={field: None})
        assert res.status_code == 422, field


async def test_future_scope_on_one_off_only_touches_that_row(client):
    food = await category_id(client, "Food")
    first = await add_transaction(client, food, date="2099-01-01")
    await add_transaction(client, food, date="2099-02-01")

    res = await client.delete(f"/transactions/{first['id']}?scope=future")
    assert res.status_code == 204, res.text
    assert (await client.get("/transactions")).json()["total"] == 1


async def test_csv_import_skips_bad_rows(client):
    csv_text = "date,amount,type,category\n2026-08-01,100,expense,Food\nnot-a-date,50,expense,Food\n"
    mapping = {"date": "date", "amount": "amount", "type": "type", "category": "category"}
    res = await client.post(
        "/import-export/import/csv/confirm",
        files={"file": ("a.csv", csv_text, "text/csv")},
        data={"mapping": json.dumps(mapping)},
    )
    assert res.status_code == 200, res.text
    assert res.json() == {"inserted": 1, "total_parsed": 2}
    assert (await client.get("/transactions")).json()["total"] == 1


async def test_insights_are_cached_as_a_list(client, db_engine):
    food = await category_id(client, "Food")
    await add_transaction(client, food)
    await client.post("/budgets", json={"category_id": food, "monthly_limit": "100", "month": 8, "year": 2026})
    url = "/ai/insights?month=8&year=2026"

    first = await client.get(url)
    assert first.status_code == 200, first.text
    assert {i["type"] for i in first.json()} == {"spending", "budget_warning"}
    assert (await client.get(url)).json() == first.json()

    # An expired entry is refreshed, not duplicated
    async with db_engine.begin() as conn:
        await conn.execute(
            text("UPDATE ai_insight_cache SET expires_at = :t"),
            {"t": datetime.now(timezone.utc) - timedelta(days=1)},
        )
    res = await client.get(url)
    assert res.status_code == 200, res.text
