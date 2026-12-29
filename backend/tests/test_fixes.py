"""Budgets, categories, dashboard, CSV and AI: real app, real test database."""
import csv
import io
import json
from datetime import date
from types import SimpleNamespace

from sqlalchemy import func, select, text

from app.config import get_settings
from app.database import SessionLocal
from app.models.ai_cache import AIInsightCache
from app.services import ai_client
from tests.test_api import add_transaction, category_id

OTHER_USER = "22222222-2222-2222-2222-222222222222"
OTHER_CATEGORY = "33333333-3333-3333-3333-333333333333"
MAPPING = {"date": "date", "amount": "amount", "type": "type", "category": "category", "description": "description"}


async def new_category(client, name, parent=None):
    res = await client.post("/categories", json={"name": name, "parent_category_id": parent})
    assert res.status_code == 201, res.text
    return res.json()["id"]


async def set_budget(client, cat_id, limit="1000", month=8, year=2026):
    body = {"category_id": cat_id, "monthly_limit": limit, "month": month, "year": year}
    res = await client.post("/budgets", json=body)
    assert res.status_code == 201, res.text
    return res.json()["id"]


async def budgets(client, month=8, year=2026):
    return (await client.get(f"/budgets?month={month}&year={year}")).json()


async def make_other_users_category(db_engine):
    async with db_engine.begin() as conn:
        await conn.execute(text(f"INSERT INTO users (id, email, name) VALUES ('{OTHER_USER}', 'o@x', 'O')"))
        await conn.execute(text(
            "INSERT INTO categories (id, user_id, name, is_custom) "
            f"VALUES ('{OTHER_CATEGORY}', '{OTHER_USER}', 'Theirs', TRUE)"
        ))


async def upload(client, csv_text, step="confirm", mapping=MAPPING, **form):
    data = {"mapping": json.dumps(mapping), **form} if step == "confirm" else None
    return await client.post(
        f"/import-export/import/csv/{step}", files={"file": ("a.csv", csv_text, "text/csv")}, data=data
    )


# CSV import

async def test_csv_duplicates_are_left_out_unless_asked_for(client, db_engine):
    food = await category_id(client, "Food")
    await add_transaction(client, food, amount="100", date="2026-08-01", description="Tea")
    deleted = await add_transaction(client, food, amount="30", date="2026-08-01", description="Bus")
    await client.delete(f"/transactions/{deleted['id']}")
    await make_other_users_category(db_engine)
    async with db_engine.begin() as conn:
        await conn.execute(text(
            "INSERT INTO transactions (id, user_id, amount, type, category_id, description, date) VALUES "
            f"(gen_random_uuid(), '{OTHER_USER}', 70, 'expense', '{OTHER_CATEGORY}', 'Theirs', '2026-08-01')"
        ))

    csv_text = (
        "date,amount,type,category,description\n"
        "2026-08-01,100.00,expense,Food,Tea\n"  # already recorded
        "2026-08-01,100,income,Food,Tea\n"  # another type
        "2026-08-02,100,expense,Food,Tea\n"  # another date
        "2026-08-01,30,expense,Food,Bus\n"  # only in the trash
        "2026-08-01,70,expense,Food,Theirs\n"  # another user's
        "2026-08-03,5,expense,Food,Twice\n"
        "2026-08-03,5,expense,Food,Twice\n"
    )
    assert (await upload(client, csv_text, step="check")).status_code == 422  # no mapping
    res = await client.post(
        "/import-export/import/csv/check",
        files={"file": ("a.csv", csv_text, "text/csv")},
        data={"mapping": json.dumps(MAPPING)},
    )
    assert res.json() == {"duplicates": 1}, res.text
    assert (await client.get("/transactions")).json()["total"] == 1  # checking saves nothing

    body = (await upload(client, csv_text)).json()
    assert (body["inserted"], body["duplicates"], body["total_parsed"]) == (6, 1, 7)

    res = await upload(client, csv_text, include_duplicates="true")
    assert (res.json()["inserted"], res.json()["duplicates"]) == (7, 0), res.text


async def test_csv_leaves_out_only_as_many_rows_as_are_saved(client):
    food = await category_id(client, "Food")
    await add_transaction(client, food, amount="20", date="2026-08-01", description="Tea")
    csv_text = "date,amount,type,category,description\n" + "2026-08-01,20,expense,Food,Tea\n" * 2

    body = (await upload(client, csv_text)).json()
    assert (body["inserted"], body["duplicates"]) == (1, 1)
    assert (await client.get("/transactions")).json()["total"] == 2


async def test_csv_same_file_twice_adds_nothing(client):
    csv_text = (
        "date,amount,type,category,description\n"
        + "2026-08-01,20,expense,Food,Tea\n" * 2
        + "2026-08-02,35,expense,Food,\n"  # no description
    )
    assert (await upload(client, csv_text)).json()["inserted"] == 3

    body = (await upload(client, csv_text)).json()
    assert (body["inserted"], body["duplicates"]) == (0, 3)
    assert (await client.get("/transactions")).json()["total"] == 3


async def test_csv_import_applies_the_forms_year_limits(client):
    csv_text = (
        "date,amount,type\n31/12/1999,5,expense\n01/01/2000,5,expense\n"
        "31/12/2100,5,expense\n01/01/2101,5,expense\n15/08/1990,5,expense\n"
    )
    body = (await upload(client, csv_text)).json()
    assert (body["inserted"], body["total_parsed"]) == (2, 5)
    assert [(e["row"], e["field"]) for e in body["errors"]] == [(2, "date"), (5, "date"), (6, "date")]
    assert body["errors"][0]["message"] == "the year must be between 2000 and 2100"


# Budgets

async def test_budget_list_has_ids(client):
    budget = await set_budget(client, await category_id(client, "Food"))
    assert (await budgets(client))[0]["id"] == budget


async def test_parent_budget_includes_subcategories(client):
    food = await category_id(client, "Food")
    dining = await new_category(client, "Dining", food)
    await set_budget(client, food)
    await add_transaction(client, food, amount="100")
    await add_transaction(client, dining, amount="50")

    budget = (await budgets(client))[0]
    assert (float(budget["spent"]), budget["category_name"]) == (150, "Food")


# Categories

async def test_deleting_a_category_keeps_past_reports(client, set_today):
    set_today(date(2026, 10, 15))
    pets = await new_category(client, "Pets")
    vet = await new_category(client, "Vet", pets)
    await add_transaction(client, vet, amount="70")
    await set_budget(client, pets, month=8)
    await set_budget(client, pets, month=10)

    async def reports():
        return [
            (await client.get(f"/dashboard/{name}?month=8&year=2026")).json()
            for name in ("spending-by-category", "spending-by-top-category", "budget-progress")
        ]

    before = await reports()
    assert (await client.delete(f"/categories/{pets}")).status_code == 204

    assert await reports() == before
    assert await budgets(client, month=10) == []
    live = [c["name"] for c in (await client.get("/categories")).json()]
    assert "Pets" not in live and "Vet" not in live

    # A subcategory cannot come back without its parent
    assert (await client.post(f"/categories/{vet}/restore")).status_code == 200
    live = [c["name"] for c in (await client.get("/categories")).json()]
    assert "Pets" in live and "Vet" in live


async def test_category_names_are_unique_ignoring_case(client):
    pets = await new_category(client, "Pets")
    assert (await client.post("/categories", json={"name": " pETS "})).status_code == 400
    assert (await client.post("/categories", json={"name": "food"})).status_code == 400
    assert (await client.post("/categories", json={"name": "  "})).status_code == 400
    other = await new_category(client, "Animals")
    assert (await client.patch(f"/categories/{other}", json={"name": "PETS"})).status_code == 400
    await new_category(client, "Pets", other)  # fine under a different parent

    await client.delete(f"/categories/{pets}")
    again = await new_category(client, "pets")
    assert (await client.post(f"/categories/{pets}/restore")).status_code == 400
    assert again != pets


async def test_parent_rules(client, db_engine):
    await make_other_users_category(db_engine)
    pets = await new_category(client, "Pets")
    vet = await new_category(client, "Vet", pets)
    for parent, status in ((pets, 400), (OTHER_CATEGORY, 404), (vet, 400)):
        res = await client.patch(f"/categories/{pets}", json={"parent_category_id": parent})
        assert res.status_code == status, parent
    res = await client.post("/categories", json={"name": "X", "parent_category_id": vet})
    assert res.status_code == 400


async def test_only_own_active_categories_can_be_used(client, db_engine):
    await make_other_users_category(db_engine)
    food = await category_id(client, "Food")
    pets = await new_category(client, "Pets")
    old = await add_transaction(client, pets)
    tx = await add_transaction(client, food)
    await client.delete(f"/categories/{pets}")

    base = {"amount": "1", "type": "expense", "date": "2026-08-10"}
    for bad in (OTHER_CATEGORY, pets):
        assert (await client.post("/transactions", json={**base, "category_id": bad})).status_code == 404
        assert (await client.patch(f"/transactions/{tx['id']}", json={"category_id": bad})).status_code == 404
        body = {"category_id": bad, "monthly_limit": "1", "month": 8, "year": 2026}
        assert (await client.post("/budgets", json=body)).status_code == 404

    # An old transaction may keep the deleted category while being edited
    res = await client.patch(f"/transactions/{old['id']}", json={"amount": "9", "category_id": pets})
    assert res.status_code == 200, res.text


# Dashboard

async def test_compare_has_income_and_money_is_text(client):
    food = await category_id(client, "Food")
    salary = await category_id(client, "Salary")
    await add_transaction(client, salary, type="income", amount="1000", date="2026-07-05")
    await add_transaction(client, salary, type="income", amount="1500", date="2026-08-05")
    await add_transaction(client, food, amount="10.10")

    res = (await client.get("/dashboard/compare?month1=7&year1=2026&month2=8&year2=2026")).json()
    assert (res["month1_income"], res["month2_income"]) == ("1000.0000", "1500.0000")
    assert (res["month1_total"], res["month2_total"], res["delta"]) == ("0", "10.1000", "10.1000")

    summary = (await client.get("/dashboard/summary?month=8&year=2026")).json()
    assert all(isinstance(v, str) for v in summary.values()), summary
    await set_budget(client, food)
    for url in ("spending-by-category", "spending-by-top-category"):
        assert (await client.get(f"/dashboard/{url}?month=8&year=2026")).json()[0]["total"] == "10.1000"
    progress = (await client.get("/dashboard/budget-progress?month=8&year=2026")).json()[0]
    assert progress["spent"] == "10.1000"


async def test_trend_includes_empty_months(client, set_today):
    set_today(date(2026, 10, 15))
    assert (await client.get("/dashboard/spending-trend?months=3")).json() == []

    await add_transaction(client, await category_id(client, "Food"), amount="5")
    trend = (await client.get("/dashboard/spending-trend?months=3")).json()
    assert [(t["year"], t["month"], t["total"]) for t in trend] == [
        (2026, 8, "5.0000"), (2026, 9, "0"), (2026, 10, "0"),
    ]


# CSV

async def test_export_defuses_formulas(client):
    food = await category_id(client, "Food")
    await add_transaction(client, food, description="=HYPERLINK(1)", notes="@sum", payment_method="+1")

    exported = (await client.get("/import-export/export/csv")).text
    assert "'=HYPERLINK(1)" in exported and "'@sum" in exported and "'+1" in exported

    res = await upload(
        client, exported,
        mapping={**MAPPING, "notes": "notes", "payment_method": "payment_method"},
        include_duplicates="true",  # the row being re-imported is already there
    )
    assert res.json()["inserted"] == 1, res.text
    rows = (await client.get("/transactions")).json()["rows"]
    assert {(r["description"], r["notes"], r["payment_method"]) for r in rows} == {("=HYPERLINK(1)", "@sum", "+1")}


async def test_import_reads_indian_dates_and_amounts(client):
    csv_text = (
        "date,amount,type\n"
        '03/04/2026,"1,23,456.50",expense\n'
        "05-06-2026,₹500,expense\n"
        '2026-07-08,"₹ 1,234,567",income\n'
    )
    res = await upload(client, "\ufeff" + csv_text)
    assert res.json()["inserted"] == 3, res.text
    rows = (await client.get("/transactions")).json()["rows"]
    assert sorted((r["date"], r["amount"]) for r in rows) == [
        ("2026-04-03", "123456.5000"), ("2026-06-05", "500.0000"), ("2026-07-08", "1234567.0000"),
    ]


async def test_import_reports_bad_rows(client):
    csv_text = 'date,amount,type\n2026-08-01,100,expense\n31/02/2026,5,expense\n2026-08-01,"1,5",expense\n'
    preview = (await upload(client, csv_text, step="preview")).json()
    assert preview["headers"] == ["date", "amount", "type"]
    assert len(preview["sample_rows"]) == preview["row_count"] == 3

    res = (await upload(client, csv_text)).json()
    assert (res["inserted"], res["total_parsed"]) == (1, 3)
    assert [(e["row"], e["field"]) for e in res["errors"]] == [(3, "date"), (4, "amount")]


async def test_import_skips_amounts_with_more_than_2_decimals(client):
    csv_text = "date,amount,type\n2026-08-01,10.5,expense\n2026-08-01,10.505,expense\n2026-08-01,10.2500,expense\n"
    res = (await upload(client, csv_text)).json()

    assert (res["inserted"], res["total_parsed"]) == (2, 3)
    assert res["errors"] == [{"row": 3, "field": "amount", "message": "Amount has more than 2 decimal places"}]
    rows = (await client.get("/transactions")).json()["rows"]
    assert sorted(r["amount"] for r in rows) == ["10.2500", "10.5000"]


async def test_export_always_writes_2_decimals(client):
    food = await category_id(client, "Food")
    for amount in ("45000", "45000.5", "0.05"):
        await add_transaction(client, food, amount=amount)

    exported = (await client.get("/import-export/export/csv")).text.lstrip("\ufeff")

    amounts = sorted(row["amount"] for row in csv.DictReader(io.StringIO(exported)))
    assert amounts == ["0.05", "45000.00", "45000.50"]


async def test_upload_limit_is_2mb(client):
    big = "date,amount,type\n" + "2026-08-01,1,expense\n" * 110_000
    for step in ("preview", "confirm"):
        assert (await upload(client, big, step=step)).status_code == 413, step


# AI

def reworded(request):
    """A fake rewording that keeps every figure and name."""
    sentences = json.loads(request["messages"][-1]["content"])
    return json.dumps({"sentences": [f"Hey! {s}" for s in sentences]})


def fake_ai(monkeypatch, answers):
    """Pretend to be the AI provider. Each call takes the next answer; an exception is raised."""
    calls = []

    async def create(**kwargs):
        calls.append(kwargs)
        answer = answers.pop(0)
        if isinstance(answer, Exception):
            raise answer
        if callable(answer):
            answer = answer(kwargs)
        return SimpleNamespace(choices=[SimpleNamespace(message=SimpleNamespace(content=answer))])

    async def close():
        pass

    client_stub = SimpleNamespace(chat=SimpleNamespace(completions=SimpleNamespace(create=create)), close=close)
    monkeypatch.setattr(ai_client, "AsyncOpenAI", lambda **kwargs: client_stub)
    monkeypatch.setattr(get_settings(), "ai_api_key", "test-key")
    return calls


async def cache_count():
    async with SessionLocal() as db:
        return await db.scalar(select(func.count()).select_from(AIInsightCache))


async def ask(client):
    body = {"question": "How much?", "context_month": 8, "context_year": 2026}
    return await client.post("/ai/ask", json=body)


async def test_not_configured_is_not_cached(client):
    await add_transaction(client, await category_id(client, "Food"))
    assert "not switched on" in (await ask(client)).json()["notice"]
    assert await cache_count() == 0


async def test_answers_follow_the_data_and_errors_are_not_cached(client, monkeypatch):
    calls = fake_ai(monkeypatch, [RuntimeError("down"), "one", "two"])
    food = await category_id(client, "Food")
    await add_transaction(client, food)

    assert (await ask(client)).json()["source"] == "app"
    assert await cache_count() == 0
    assert (await ask(client)).json()["answer"] == "one"
    assert (await ask(client)).json()["answer"] == "one"  # cached
    await add_transaction(client, food)
    assert (await ask(client)).json()["answer"] == "two"
    assert len(calls) == 3


async def test_insights_survive_an_ai_outage(client, monkeypatch):
    fake_ai(monkeypatch, [RuntimeError("down")] * 5)
    food = await category_id(client, "Food")
    await add_transaction(client, food)
    await set_budget(client, food, limit="100")
    res = await client.get("/ai/insights?month=8&year=2026")
    assert res.status_code == 200, res.text
    assert res.json()[0]["type"] == "budget_warning"
    assert await cache_count() == 0


async def test_budget_warning_names_the_category(client):
    food = await category_id(client, "Food")
    await add_transaction(client, food)
    await set_budget(client, food, limit="100")
    insights = (await client.get("/ai/insights?month=8&year=2026")).json()
    warning = next(i for i in insights if i["type"] == "budget_warning")
    assert "Food" in warning["title"] and "Food" in warning["description"]
    assert food not in warning["title"] + warning["description"]
