"""Download, delete, category kinds, AI limits and the demo user."""
import asyncio
import json

import pytest
from sqlalchemy import func, select

from app.config import get_settings
from app.database import Base, SessionLocal
from app.models.user import User
from app.services.account import USER_TABLES
from tests.test_api import add_transaction, category_id
from tests.test_fixes import fake_ai, new_category, reworded
from tests.test_isolation import new_user


async def rows_of(user_id):
    """How many rows each table holds for this user."""
    counts = {}
    async with SessionLocal() as db:
        for table in Base.metadata.sorted_tables:
            if table.name == "users":
                column = table.c.id
            elif table.name == "ai_usage":
                column = table.c.scope
            else:
                column = table.c.user_id
            counts[table.name] = await db.scalar(
                select(func.count()).select_from(table).where(column == user_id)
            )
    return counts


async def ask(client, question="How much?"):
    body = {"question": question, "context_month": 8, "context_year": 2026}
    return await client.post("/ai/ask", json=body)


async def with_spending(client):
    """A user with no records is answered without the AI, so give them some."""
    await add_transaction(client, await category_id(client, "Food"))
    return client


async def fill(client, monkeypatch):
    """Put at least one row in every table the app writes for a user."""
    fake_ai(monkeypatch, ["answer"] * 10)
    food = await category_id(client, "Food")
    await add_transaction(client, food, is_recurring=True, recurring_frequency="monthly", description="Rent")
    await client.post("/budgets", json={"category_id": food, "monthly_limit": "100", "month": 8, "year": 2026})
    assert (await ask(client)).status_code == 200


def test_delete_covers_every_table_with_a_user_id():
    with_user = {t.name for t in Base.metadata.sorted_tables if "user_id" in t.c}
    assert with_user == {m.__tablename__ for m in USER_TABLES}


async def test_export_has_all_my_data_as_text_money(client, monkeypatch):
    await fill(client, monkeypatch)
    res = await client.get("/account/export")
    assert res.headers["content-disposition"].endswith("flux-data.json")
    data = res.json()
    assert data["transactions"][0]["amount"] == "250.5000"
    assert data["budgets"][0]["monthly_limit"] == "100.0000"
    assert len(data["recurring_series"]) == 1 and len(data["ai_insight_cache"]) == 1
    assert data["ai_usage"][0]["count"] == 1
    assert "session_version" not in data["user"]


async def test_delete_account_leaves_nothing_behind(make_client, monkeypatch):
    a = await new_user(make_client, "gone")
    b = await new_user(make_client, "stays")
    await fill(a, monkeypatch)
    await fill(b, monkeypatch)
    a_id = (await a.get("/auth/me")).json()["id"]
    b_id = (await b.get("/auth/me")).json()["id"]
    before = await rows_of(b_id)

    for body in ({}, {"confirm": "delete"}, {"confirm": "yes"}):
        assert (await a.request("DELETE", "/account", json=body)).status_code == 422
    assert (await rows_of(a_id))["users"] == 1

    copy = make_client(a_id)
    res = await a.request("DELETE", "/account", json={"confirm": "DELETE"})
    assert res.status_code == 204, res.text
    assert 'flux_session=""' in res.headers["set-cookie"]
    assert set((await rows_of(a_id)).values()) == {0}
    assert await rows_of(b_id) == before
    assert (await copy.get("/auth/me")).status_code == 401


# Category kinds

async def test_type_and_category_kind_must_match(client):
    food = await category_id(client, "Food")
    salary = await category_id(client, "Salary")
    base = {"amount": "1", "date": "2026-08-10"}
    for kind, cat in (("income", food), ("expense", salary)):
        res = await client.post("/transactions", json={**base, "type": kind, "category_id": cat})
        assert res.status_code == 400, res.text

    tx = await add_transaction(client, food)
    for change in ({"category_id": salary}, {"type": "income"}):
        assert (await client.patch(f"/transactions/{tx['id']}", json=change)).status_code == 400
    res = await client.patch(f"/transactions/{tx['id']}", json={"type": "income", "category_id": salary})
    assert res.status_code == 200, res.text

    body = {"category_id": salary, "monthly_limit": "1", "month": 8, "year": 2026}
    assert (await client.post("/budgets", json=body)).status_code == 400


async def test_series_edits_keep_the_kind_matching(client):
    food = await category_id(client, "Food")
    series = await add_transaction(client, food, is_recurring=True, recurring_frequency="monthly")
    url = f"/transactions/{series['id']}?scope=future"
    assert (await client.patch(url, json={"type": "income"})).status_code == 400
    salary = await category_id(client, "Salary")
    assert (await client.patch(url, json={"type": "income", "category_id": salary})).status_code == 200


async def test_subcategories_take_the_parent_kind(client):
    salary = await category_id(client, "Salary")
    res = await client.post("/categories", json={"name": "Bonus", "parent_category_id": salary})
    assert res.json()["kind"] == "income", res.text
    bonus = res.json()["id"]
    res = await client.post(
        "/categories", json={"name": "X", "parent_category_id": salary, "kind": "expense"}
    )
    assert res.status_code == 400
    food = await category_id(client, "Food")
    assert (await client.patch(f"/categories/{bonus}", json={"parent_category_id": food})).status_code == 400
    res = await client.post("/categories", json={"name": "Gifts", "kind": "income"})
    assert res.json()["kind"] == "income"
    assert (await client.post("/categories", json={"name": "Bad", "kind": "other"})).status_code == 422
    await new_category(client, "Pets")  # no kind given means expense


async def test_csv_import_matches_categories_of_the_row_type(client):
    csv_text = (
        "date,amount,type,category\n"
        "2026-08-03,5,income,Food\n"      # an expense category, so "Other income"
        "2026-08-02,5,income,salary\n"
        "2026-08-01,5,expense,Salary\n"   # an income category, so "Other"
    )
    mapping = {"date": "date", "amount": "amount", "type": "type", "category": "category"}
    res = await client.post(
        "/import-export/import/csv/confirm",
        files={"file": ("a.csv", csv_text, "text/csv")},
        data={"mapping": json.dumps(mapping)},
    )
    assert res.json()["inserted"] == 3, res.text
    names = {c["id"]: c["name"] for c in (await client.get("/categories")).json()}
    rows = (await client.get("/transactions")).json()["rows"]
    assert [names[r["category_id"]] for r in rows] == ["Other income", "Salary", "Other"]


# AI limits

async def test_each_user_has_a_daily_question_limit(make_client, monkeypatch):
    calls = fake_ai(monkeypatch, ["answer"] * 10)
    monkeypatch.setattr(get_settings(), "ai_user_daily_limit", 2)
    a = await with_spending(await new_user(make_client, "asker"))
    b = await with_spending(await new_user(make_client, "other"))

    for question in ("one", "two"):
        assert (await ask(a, question)).status_code == 200
    res = await ask(a, "three")
    assert res.status_code == 429
    assert "2 AI questions" in res.json()["detail"]
    assert (await ask(a, "one")).status_code == 200  # a saved answer costs nothing
    assert (await ask(b, "one")).status_code == 200
    assert len(calls) == 3


async def test_the_whole_app_has_a_daily_limit(make_client, monkeypatch):
    calls = fake_ai(monkeypatch, ["answer"] * 10)
    monkeypatch.setattr(get_settings(), "ai_app_daily_limit", 1)
    a = await with_spending(await new_user(make_client, "first"))
    b = await with_spending(await new_user(make_client, "second"))

    assert (await ask(a)).status_code == 200
    res = await ask(b)
    assert res.status_code == 429 and "everyone" in res.json()["detail"]
    # The refused question is not taken from B's own allowance
    assert (await b.get("/account/export")).json()["ai_usage"] == []

    # Insights still show, in plain words
    food = await category_id(b, "Food")
    await b.post("/budgets", json={"category_id": food, "monthly_limit": "100", "month": 8, "year": 2026})
    res = await b.get("/ai/insights?month=8&year=2026")
    assert res.status_code == 200, res.text
    assert res.json()[0]["description"].startswith("You've spent")
    assert len(calls) == 1


async def test_questions_arriving_together_cannot_pass_the_limit(client, monkeypatch):
    calls = fake_ai(monkeypatch, ["answer"] * 10)
    monkeypatch.setattr(get_settings(), "ai_user_daily_limit", 2)
    await with_spending(client)
    results = await asyncio.gather(*(ask(client, f"question {n}") for n in range(5)))
    assert sorted(r.status_code for r in results) == [200, 200, 429, 429, 429]
    assert len(calls) == 2


async def test_insights_use_one_request_and_have_their_own_limit(client, monkeypatch):
    calls = fake_ai(monkeypatch, [reworded] * 3)
    monkeypatch.setattr(get_settings(), "ai_user_daily_insights_limit", 1)
    food = await category_id(client, "Food")
    await add_transaction(client, food)
    await client.post("/budgets", json={"category_id": food, "monthly_limit": "100", "month": 8, "year": 2026})
    url = "/ai/insights?month=8&year=2026"

    assert [i["description"].startswith("Hey! ") for i in (await client.get(url)).json()] == [True]
    assert len(calls) == 1
    await add_transaction(client, food)  # new numbers, but no refreshes left today
    assert (await client.get(url)).json()[0]["description"].startswith("You've spent")  # the budget comes first
    assert len(calls) == 1
    data = (await client.get("/account/export")).json()
    assert data["ai_usage"] == [{"day": data["ai_usage"][0]["day"], "kind": "insights", "count": 1}]


async def test_a_long_question_is_refused(client):
    assert (await ask(client, "x" * 501)).status_code == 422


# Demo user

async def test_demo_user_script(db_engine, monkeypatch, capsys):
    from app.demo import main

    await main()
    await main()  # running it again starts over
    assert "flux_session=" in capsys.readouterr().out
    async with SessionLocal() as db:
        ids = (await db.execute(select(User.id).where(User.google_sub == "demo"))).scalars().all()
    assert len(ids) == 1
    counts = await rows_of(ids[0])
    assert counts["categories"] == 16 and counts["budgets"] == 3 and counts["transactions"] > 7

    monkeypatch.setattr(get_settings(), "app_env", "production")
    with pytest.raises(SystemExit):
        await main()
