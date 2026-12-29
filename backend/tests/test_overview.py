"""Overview totals, and searching, sorting and totalling the transaction list."""
from datetime import date
from decimal import Decimal

import pytest_asyncio

from test_api import add_transaction, category_id

OVERVIEW = "/dashboard/overview?month=1&year=2026"


@pytest_asyncio.fixture
async def other_client(make_client, db):
    from app.services.auth import sign_in

    user = await sign_in(db, {"sub": "222", "email": "b@example.com", "name": "B"}, confirm_adult=True)
    await db.commit()
    return make_client(user.id)


async def budget(client, cat_id, limit, month=1, year=2026):
    body = {"category_id": cat_id, "monthly_limit": limit, "month": month, "year": year}
    res = await client.post("/budgets", json=body)
    assert res.status_code == 201, res.text


def money(value):
    return Decimal(value)


async def test_overview_of_a_new_user_is_empty(client, set_today):
    set_today(date(2026, 1, 20))
    data = (await client.get(OVERVIEW)).json()

    assert data["has_transactions"] is False
    assert data["savings_rate"] is None  # no income, so no rate
    assert data["budgets"] == [] and data["recent"] == []
    assert [(m["year"], m["month"]) for m in data["cash_flow"]] == [(2025, 11), (2025, 12), (2026, 1)]
    assert all(money(m["net"]) == 0 for m in data["cash_flow"])


async def test_overview_totals_cover_the_chosen_month_and_two_before(client, set_today):
    set_today(date(2026, 1, 20))
    salary = await category_id(client, "Salary")
    food = await category_id(client, "Food")
    await add_transaction(client, salary, type="income", amount="50000", date="2026-01-01")
    await add_transaction(client, food, amount="900.25", date="2026-01-10", description="Groceries")
    await add_transaction(client, food, amount="100.75", date="2025-12-31")
    await add_transaction(client, food, amount="70", date="2025-11-01")
    await add_transaction(client, food, amount="999", date="2025-10-31")  # too old to show
    trashed = await add_transaction(client, food, amount="555", date="2026-01-11")
    await client.delete(f"/transactions/{trashed['id']}")
    await budget(client, food, "1000")

    res = await client.get(OVERVIEW)
    assert res.status_code == 200, res.text
    data = res.json()

    assert data["has_transactions"] is True
    assert isinstance(data["income"], str)  # money is never a JSON number
    assert money(data["income"]) == 50000
    assert money(data["expenses"]) == Decimal("900.25")
    assert money(data["savings"]) == Decimal("49099.75")
    assert money(data["savings_rate"]).quantize(Decimal("0.001")) == Decimal("0.982")
    assert [money(m["expenses"]) for m in data["cash_flow"]] == [70, Decimal("100.75"), Decimal("900.25")]
    assert money(data["budgets"][0]["percent_used"]) == Decimal("90.0")
    assert data["budgets"][0]["status"] == "warning"
    assert data["budgets_at_risk"] == 1
    assert [r["description"] for r in data["recent"]] == ["Groceries", "Lunch"]
    assert data["recent"][0]["category_name"] == "Food"


async def test_overview_leaves_out_upcoming_rows(client, set_today):
    set_today(date(2026, 1, 5))
    food = await category_id(client, "Food")
    await add_transaction(client, food, amount="10", date="2026-01-03",
                          is_recurring=True, recurring_frequency="weekly")

    data = (await client.get(OVERVIEW)).json()
    assert money(data["expenses"]) == 10  # the repeats later in January have not happened
    assert len(data["recent"]) == 1


async def test_overview_and_list_never_show_another_user(client, other_client, set_today):
    set_today(date(2026, 1, 20))
    food = await category_id(client, "Food")
    await add_transaction(client, food, description="Private lunch", date="2026-01-10")

    data = (await other_client.get(OVERVIEW)).json()
    assert data["has_transactions"] is False
    assert money(data["expenses"]) == 0 and data["recent"] == []

    page = (await other_client.get("/transactions", params={"q": "lunch", "category_id": food})).json()
    assert page["total"] == 0 and page["rows"] == []
    assert page["has_any"] is False and money(page["expense_total"]) == 0


async def test_search_treats_wildcards_as_text(client, set_today):
    set_today(date(2026, 1, 20))
    food = await category_id(client, "Food")
    for description in ("Coffee 100% arabica", "Coffee 100 grams", "a_b", "axb"):
        await add_transaction(client, food, description=description, date="2026-01-10")

    async def found(q):
        rows = (await client.get("/transactions", params={"q": q})).json()["rows"]
        return sorted(r["description"] for r in rows)

    assert await found("COFFEE") == ["Coffee 100 grams", "Coffee 100% arabica"]
    assert await found("100%") == ["Coffee 100% arabica"]
    assert await found("a_b") == ["a_b"]
    assert await found("nothing like this") == []


async def test_search_matches_category_names(client, other_client, set_today):
    set_today(date(2026, 1, 20))
    food = await category_id(client, "Food")
    res = await client.post("/categories", json={"name": "Dining", "parent_category_id": food})
    assert res.status_code == 201, res.text
    await add_transaction(client, food, description=None, date="2026-01-10")
    await add_transaction(client, res.json()["id"], description="Dinner", date="2026-01-11")
    await add_transaction(client, await category_id(client, "Travel"), description="Cab", date="2026-01-12")

    async def found(who, q):
        rows = (await who.get("/transactions", params={"q": q})).json()["rows"]
        return [r["description"] for r in rows]

    assert await found(client, "foo") == ["Dinner", None]  # the subcategory too
    assert await found(client, "dining") == ["Dinner"]
    assert await found(client, "cab") == ["Cab"]

    # The other user has their own Food category, and sees only their own rows
    await add_transaction(other_client, await category_id(other_client, "Food"),
                          description="Theirs", date="2026-01-10")
    assert await found(other_client, "food") == ["Theirs"]
    assert "Theirs" not in await found(client, "food")


async def test_parent_category_filter_includes_subcategories(client, set_today):
    set_today(date(2026, 1, 20))
    pets = (await client.post("/categories", json={"name": "Pets"})).json()["id"]
    vet = (await client.post("/categories", json={"name": "Vet", "parent_category_id": pets})).json()["id"]
    await add_transaction(client, pets, description="Food bowl", date="2026-01-02")
    await add_transaction(client, vet, description="Check-up", date="2026-01-03")

    async def found(cat_id):
        rows = (await client.get("/transactions", params={"category_id": cat_id})).json()["rows"]
        return [r["description"] for r in rows]

    assert await found(pets) == ["Check-up", "Food bowl"]
    assert await found(vet) == ["Check-up"]


async def test_list_totals_and_sorting_across_pages(client, set_today):
    set_today(date(2026, 1, 20))
    salary = await category_id(client, "Salary")
    food = await category_id(client, "Food")
    await add_transaction(client, salary, type="income", amount="1000", date="2026-01-01")
    for day, amount in ((2, "30"), (3, "10"), (4, "20"), (5, "20")):
        await add_transaction(client, food, amount=amount, date=f"2026-01-{day:02d}")

    page = (await client.get("/transactions", params={"page_size": 2})).json()
    assert page["total"] == 5 and page["has_any"] is True
    assert money(page["income_total"]) == 1000 and money(page["expense_total"]) == 80

    async def all_pages(sort):
        rows = []
        for number in (1, 2, 3):
            params = {"sort": sort, "type": "expense", "page_size": 2, "page": number}
            rows += (await client.get("/transactions", params=params)).json()["rows"]
        return [(int(money(r["amount"])), r["date"][-2:]) for r in rows]

    assert await all_pages("amount") == [(30, "02"), (20, "05"), (20, "04"), (10, "03")]
    assert await all_pages("amount_asc") == [(10, "03"), (20, "05"), (20, "04"), (30, "02")]
    assert [day for _, day in await all_pages("date_asc")] == ["02", "03", "04", "05"]

    # An empty result still says the user has data, so the page does not look brand new
    none = (await client.get("/transactions", params={"date_from": "2025-01-01", "date_to": "2025-01-31"})).json()
    assert none["total"] == 0 and none["has_any"] is True


async def test_insights_put_budgets_first_and_name_the_month(client, set_today):
    set_today(date(2026, 1, 20))
    food = await category_id(client, "Food")
    travel = await category_id(client, "Travel")
    await add_transaction(client, travel, amount="900", date="2026-01-02")
    await add_transaction(client, food, amount="150", date="2026-01-03")
    await budget(client, travel, "1000")  # 90%: near the limit
    await budget(client, food, "100")  # 150%: over it

    insights = (await client.get("/ai/insights?month=1&year=2026")).json()
    assert [i["title"] for i in insights[:2]] == ["Budget exceeded: Food", "Budget near limit: Travel"]
    assert "January 2026" in insights[0]["description"]
    assert not any("this month" in i["description"] for i in insights)


async def test_bad_amounts_and_years_are_rejected(client):
    food = await category_id(client, "Food")
    body = {"amount": "10.50", "type": "expense", "category_id": food, "date": "2026-01-02"}
    for bad in ({"amount": "10.999"}, {"amount": "0.00001"}, {"amount": "1e30"}, {"date": "0202-01-02"}):
        res = await client.post("/transactions", json={**body, **bad})
        assert res.status_code == 422, (bad, res.text)
    tx = await add_transaction(client, food, amount="10.5000")  # trailing zeros are fine
    for bad in ({"amount": "10.999"}, {"date": "2101-01-01"}):
        res = await client.patch(f"/transactions/{tx['id']}", json=bad)
        assert res.status_code == 422, (bad, res.text)


async def test_an_almost_full_budget_is_not_called_full(client, set_today):
    set_today(date(2026, 1, 20))
    food = await category_id(client, "Food")
    await add_transaction(client, food, amount="999.60", date="2026-01-02")
    await budget(client, food, "1000")

    first = (await client.get("/ai/insights?month=1&year=2026")).json()[0]
    assert "99.9%" in first["description"] and "100" not in first["description"].split("%")[0]


def test_rupees_use_indian_grouping():
    from app.services.ai_data import rupees as _rupees

    assert _rupees(Decimal("900")) == "\u20b9900"
    assert _rupees(Decimal("5000")) == "\u20b95,000"
    assert _rupees(Decimal("1234567.5")) == "\u20b912,34,567.50"
