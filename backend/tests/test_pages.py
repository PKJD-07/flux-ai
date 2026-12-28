"""Income, Expenses and Cash Flow figures, and copying last month's budgets."""
from datetime import date
from decimal import Decimal

from test_api import add_transaction, category_id
from test_overview import budget, money, other_client  # noqa: F401  (fixture)

JAN = "month=1&year=2026"


async def test_income_is_grouped_by_category_and_recurring(client, set_today):
    set_today(date(2026, 1, 20))
    salary = await category_id(client, "Salary")
    freelance = await category_id(client, "Freelance")
    await add_transaction(client, salary, type="income", amount="300", date="2026-01-01",
                          is_recurring=True, recurring_frequency="monthly")
    await add_transaction(client, freelance, type="income", amount="60", date="2026-01-05")
    await add_transaction(client, freelance, type="income", amount="40", date="2026-01-06")
    await add_transaction(client, freelance, type="income", amount="10", date="2025-12-05")

    data = (await client.get(f"/dashboard/income?{JAN}")).json()

    assert [(s["category_name"], s["recurring"], money(s["total"]), s["count"]) for s in data["sources"]] == [
        ("Salary", True, 300, 1), ("Freelance", False, 100, 2)]
    assert [money(s["percent"]) for s in data["sources"]] == [75, 25]
    assert money(data["recurring_total"]) == 300 and money(data["variable_total"]) == 100
    assert len(data["history"]) == 12
    assert money(data["history"][-1]["total"]) == 400 and money(data["history"][-2]["total"]) == 10


async def test_expenses_show_the_change_from_last_month(client, set_today):
    set_today(date(2026, 1, 20))
    food = await category_id(client, "Food")
    travel = await category_id(client, "Travel")
    sub = (await client.post("/categories", json={"name": "Snacks", "parent_category_id": food})).json()["id"]
    await add_transaction(client, food, amount="100", date="2025-12-10")
    await add_transaction(client, travel, amount="80", date="2025-12-11")
    await add_transaction(client, food, amount="120", date="2026-01-10")
    await add_transaction(client, sub, amount="30", date="2026-01-11")

    data = (await client.get(f"/dashboard/expenses?{JAN}")).json()
    rows = {c["category_name"]: c for c in data["categories"]}

    assert money(data["total"]) == 150 and money(rows["Food"]["total"]) == 150  # subcategory rolls up
    assert money(rows["Food"]["change"]) == 50 and money(rows["Food"]["change_percent"]) == 50
    assert money(rows["Travel"]["total"]) == 0 and money(rows["Travel"]["change_percent"]) == -100
    assert "Snacks" not in rows


async def test_cash_flow_covers_twelve_months(client, set_today):
    set_today(date(2026, 1, 20))
    salary = await category_id(client, "Salary")
    food = await category_id(client, "Food")
    await add_transaction(client, salary, type="income", amount="1000", date="2025-02-01")
    await add_transaction(client, salary, type="income", amount="999", date="2025-01-31")  # too old
    await add_transaction(client, food, amount="250", date="2026-01-02")

    data = (await client.get(f"/dashboard/cash-flow?{JAN}")).json()

    assert (data["months"][0]["year"], data["months"][0]["month"]) == (2025, 2)
    assert money(data["totals"]["income"]) == 1000 and money(data["totals"]["net"]) == 750
    assert money(data["months"][0]["savings_rate"]) == 1
    assert data["months"][-1]["savings_rate"] is None  # no income that month


async def test_page_figures_are_private(client, other_client, set_today):
    set_today(date(2026, 1, 20))
    food = await category_id(client, "Food")
    await add_transaction(client, food, amount="100", date="2026-01-10")

    for page in ("income", "expenses", "cash-flow"):
        data = (await other_client.get(f"/dashboard/{page}?{JAN}")).json()
        assert data["has_transactions"] is False, page
    assert (await other_client.get(f"/dashboard/expenses?{JAN}")).json()["categories"] == []


async def test_copying_last_months_budgets(client, other_client, set_today):
    set_today(date(2026, 1, 20))
    food = await category_id(client, "Food")
    travel = await category_id(client, "Travel")
    bills = await category_id(client, "Bills")
    await budget(client, food, "500", month=12, year=2025)
    await budget(client, travel, "200", month=12, year=2025)
    await budget(client, bills, "90", month=12, year=2025)
    await budget(client, food, "700")  # already set for January: kept
    await budget(client, bills, "1")
    bills_id = next(b["id"] for b in (await client.get(f"/budgets?{JAN}")).json() if b["category_name"] == "Bills")
    await client.delete(f"/budgets/{bills_id}")  # deleted this month: copying brings it back

    assert (await other_client.post(f"/budgets/copy-previous?{JAN}")).json() == {"copied": 0}
    assert (await client.post(f"/budgets/copy-previous?{JAN}")).json() == {"copied": 2}
    assert (await client.post(f"/budgets/copy-previous?{JAN}")).json() == {"copied": 0}

    limits = {b["category_name"]: Decimal(b["monthly_limit"]) for b in (await client.get(f"/budgets?{JAN}")).json()}
    assert limits == {"Food": 700, "Travel": 200, "Bills": 90}


async def test_budget_status_thresholds(client, set_today):
    set_today(date(2026, 1, 20))
    for name, spent, status in (("Food", "79.99", "on_track"), ("Travel", "80", "warning"), ("Bills", "100", "over")):
        cat = await category_id(client, name)
        await budget(client, cat, "100")
        await add_transaction(client, cat, amount=spent, date="2026-01-10")
        row = next(b for b in (await client.get(f"/budgets?{JAN}")).json() if b["category_name"] == name)
        assert row["status"] == status, name


async def test_first_transaction_date(client, other_client, set_today):
    set_today(date(2026, 1, 20))
    pages = ("overview", "income", "expenses", "cash-flow")

    async def first_dates(who):
        return {(await who.get(f"/dashboard/{page}?{JAN}")).json()["first_date"] for page in pages}

    assert await first_dates(client) == {None}

    food = await category_id(client, "Food")
    trashed = await add_transaction(client, food, date="2025-03-01")
    await add_transaction(client, food, date="2025-11-15")
    await add_transaction(client, food, date="2026-01-10")
    await client.delete(f"/transactions/{trashed['id']}")

    assert await first_dates(client) == {"2025-11-15"}  # the earliest, not counting the trashed one
    assert await first_dates(other_client) == {None}
