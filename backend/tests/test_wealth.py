"""Accounts, transfers, goals: balances, progress, and keeping users apart."""
from datetime import date
from decimal import Decimal

import pytest

from test_api import add_transaction, category_id
from test_overview import money, other_client  # noqa: F401  (fixture)

TODAY = date(2026, 1, 20)
OVERVIEW = "/dashboard/overview?month=1&year=2026"


async def add_account(client, name="Bank", opening="1000", opened="2026-01-01", **extra):
    body = {"name": name, "type": "savings", "opening_balance": opening, "opening_date": opened, **extra}
    res = await client.post("/accounts", json=body)
    assert res.status_code == 201, res.text
    return res.json()["id"]


async def balances(client):
    data = (await client.get("/accounts")).json()
    return {a["name"]: money(a["balance"]) for a in data["accounts"]}


async def add_goal(client, target="1200", monthly="100", by="2026-12-31", name="Trip"):
    body = {"name": name, "icon": "✈", "target_amount": target, "target_date": by, "monthly_contribution": monthly}
    res = await client.post("/goals", json=body)
    assert res.status_code == 201, res.text
    return res.json()["id"]


async def goal(client, goal_id):
    return next(g for g in (await client.get("/goals")).json()["goals"] if g["id"] == goal_id)


async def contribute(client, goal_id, amount, day="2026-01-10"):
    return await client.post(f"/goals/{goal_id}/contributions", json={"amount": amount, "date": day})


async def test_balance_is_opening_plus_income_minus_expenses_since_then(client, set_today):
    set_today(TODAY)
    account = await add_account(client)
    salary, food = await category_id(client, "Salary"), await category_id(client, "Food")
    await add_transaction(client, salary, type="income", amount="500", date="2026-01-05", account_id=account)
    await add_transaction(client, food, amount="200", date="2026-01-06", account_id=account)
    await add_transaction(client, food, amount="70", date="2025-12-31", account_id=account)  # before opening
    await add_transaction(client, food, amount="60", date="2026-02-01", account_id=account)  # not yet
    await add_transaction(client, food, amount="999", date="2026-01-07")  # no account

    assert await balances(client) == {"Bank": 1300}
    assert money((await client.get(OVERVIEW)).json()["net_position"]) == 1300


async def test_a_transfer_changes_balances_but_not_income_or_expenses(client, set_today):
    set_today(TODAY)
    bank = await add_account(client)
    cash = await add_account(client, "Cash", opening="0", type="cash")
    food = await category_id(client, "Food")
    await add_transaction(client, food, amount="100", date="2026-01-06", account_id=bank)
    before = (await client.get(OVERVIEW)).json()

    res = await client.post("/transfers", json={"from_account_id": bank, "to_account_id": cash, "amount": "300", "date": "2026-01-10"})
    assert res.status_code == 201, res.text
    after = (await client.get(OVERVIEW)).json()

    for key in ("income", "expenses", "savings", "net_position"):
        assert after[key] == before[key], key
    assert await balances(client) == {"Bank": 600, "Cash": 300}
    same = await client.post("/transfers", json={"from_account_id": bank, "to_account_id": bank, "amount": "1", "date": "2026-01-10"})
    assert same.status_code == 400


async def test_deleting_an_account_keeps_its_transactions(client, set_today):
    set_today(TODAY)
    bank = await add_account(client)
    cash = await add_account(client, "Cash", opening="0")
    food = await category_id(client, "Food")
    await add_transaction(client, food, amount="100", date="2026-01-06", account_id=bank,
                          is_recurring=True, recurring_frequency="monthly")
    await client.post("/transfers", json={"from_account_id": bank, "to_account_id": cash, "amount": "50", "date": "2026-01-10"})

    assert (await client.delete(f"/accounts/{bank}")).status_code == 204

    rows = (await client.get("/transactions")).json()["rows"]
    assert len(rows) == 1 and rows[0]["account_id"] is None
    assert await balances(client) == {"Cash": 50}  # the money it received stays


@pytest.mark.parametrize("field,value", [
    ("last4", "123456789012"), ("last4", "12"), ("last4", "abcd"),
    ("name", "Acct 1234 5678 9012"), ("bank", "50100123456789"),
    ("opening_balance", "1.005"), ("opening_date", "2026-02-01"), ("type", "investment"),
])
async def test_bad_account_fields_are_refused(client, set_today, field, value):
    set_today(TODAY)
    body = {"name": "Bank", "type": "savings", "opening_balance": "1", "opening_date": "2026-01-01", field: value}
    res = await client.post("/accounts", json=body)
    assert res.status_code == 422
    assert field != "last4" or value not in res.text  # never repeated back
    assert (await client.get("/accounts")).json()["accounts"] == []


async def test_a_contribution_is_not_an_expense(client, set_today):
    set_today(TODAY)
    food = await category_id(client, "Food")
    await add_transaction(client, food, amount="100", date="2026-01-06")
    before = (await client.get(OVERVIEW)).json()
    goal_id = await add_goal(client)

    assert (await contribute(client, goal_id, "400")).status_code == 201
    after = (await client.get(OVERVIEW)).json()

    assert after["expenses"] == before["expenses"] and after["savings"] == before["savings"]
    assert (await client.get("/transactions")).json()["total"] == 1
    assert money(after["goals"][0]["saved"]) == 400


async def test_saved_money_never_goes_below_zero(client, set_today):
    set_today(TODAY)
    goal_id = await add_goal(client)
    await contribute(client, goal_id, "100", "2026-01-10")

    assert (await contribute(client, goal_id, "-101")).status_code == 400
    assert (await contribute(client, goal_id, "-50", "2026-01-09")).status_code == 400  # before it was there
    assert (await contribute(client, goal_id, "-40", "2026-01-15")).status_code == 201
    assert money((await goal(client, goal_id))["saved"]) == 60
    assert (await contribute(client, goal_id, "1", "2026-01-21")).status_code == 422  # the future


async def test_editing_the_saved_amount_keeps_history(client, set_today):
    set_today(TODAY)
    goal_id = await add_goal(client)
    await contribute(client, goal_id, "100")

    assert (await client.patch(f"/goals/{goal_id}", json={"saved": "250", "name": "Holiday"})).status_code == 204

    row = await goal(client, goal_id)
    assert row["name"] == "Holiday" and money(row["saved"]) == 250
    history = (await client.get(f"/goals/{goal_id}/contributions")).json()
    assert sorted(money(c["amount"]) for c in history) == [100, 150]
    assert (await client.patch(f"/goals/{goal_id}", json={"saved": "-1"})).status_code == 422
    assert (await client.patch(f"/goals/{goal_id}", json={"name": None})).status_code == 422


@pytest.mark.parametrize("target,monthly,by,saved,status,needed", [
    ("1200", "100", "2026-12-31", None, "on_track", "100.00"),
    ("1200", "99", "2026-12-31", None, "behind", "100.00"),
    ("1000", "0", "2026-03-31", None, "behind", "333.34"),
    ("500", "500", "2026-01-31", None, "on_track", "500.00"),
    ("500", "100", "2025-12-31", None, "overdue", None),
    ("500", "0", "2025-12-31", "500", "done", None),
])
async def test_goal_status(client, set_today, target, monthly, by, saved, status, needed):
    set_today(TODAY)
    goal_id = await add_goal(client, target=target, monthly=monthly, by=by)
    if saved:
        await contribute(client, goal_id, saved)

    row = await goal(client, goal_id)

    assert row["status"] == status
    assert row["monthly_needed"] == needed or money(row["monthly_needed"]) == Decimal(needed)


async def test_money_already_put_in_this_month_is_not_counted_twice(client, set_today):
    set_today(TODAY)
    goal_id = await add_goal(client, target="3000", monthly="1000", by="2026-02-28")
    await contribute(client, goal_id, "1000")

    row = await goal(client, goal_id)

    # Only February is left to pay into, and 2000 is still missing
    assert row["status"] == "behind" and money(row["monthly_needed"]) == 1500


async def test_a_refused_account_number_is_not_echoed(client, set_today):
    set_today(TODAY)
    res = await client.post("/accounts", json={"name": "HDFC 5010.0123.4567.89"})  # other fields missing

    assert res.status_code == 422 and "0123" not in res.text


async def test_user_b_cannot_see_or_touch_user_a(client, other_client, set_today):
    set_today(TODAY)
    bank = await add_account(client)
    cash = await add_account(client, "Cash")
    goal_id = await add_goal(client)
    await contribute(client, goal_id, "100")
    transfer = (await client.post("/transfers", json={"from_account_id": bank, "to_account_id": cash, "amount": "5", "date": "2026-01-10"})).json()["id"]
    theirs = await add_account(other_client, "Mine")
    food_b = await category_id(other_client, "Food")

    assert [a["name"] for a in (await other_client.get("/accounts")).json()["accounts"]] == ["Mine"]
    assert (await other_client.get("/goals")).json()["goals"] == []
    assert (await other_client.get("/transfers")).json() == []
    assert (await other_client.get(OVERVIEW)).json()["goals"] == []

    assert (await other_client.patch(f"/accounts/{bank}", json={"name": "x"})).status_code == 404
    assert (await other_client.delete(f"/accounts/{bank}")).status_code == 404
    assert (await other_client.delete(f"/transfers/{transfer}")).status_code == 404
    for pair in ((bank, theirs), (theirs, bank)):
        body = {"from_account_id": pair[0], "to_account_id": pair[1], "amount": "1", "date": "2026-01-10"}
        assert (await other_client.post("/transfers", json=body)).status_code == 404
    assert (await other_client.patch(f"/goals/{goal_id}", json={"name": "x"})).status_code == 404
    assert (await other_client.delete(f"/goals/{goal_id}")).status_code == 404
    assert (await other_client.get(f"/goals/{goal_id}/contributions")).status_code == 404
    assert (await contribute(other_client, goal_id, "1")).status_code == 404

    # Their own transaction cannot be put on someone else's account, when added or edited
    body = {"amount": "1", "type": "expense", "category_id": food_b, "date": "2026-01-10", "account_id": bank}
    assert (await other_client.post("/transactions", json=body)).status_code == 404
    mine = (await other_client.post("/transactions", json={**body, "account_id": theirs})).json()["id"]
    assert (await other_client.patch(f"/transactions/{mine}", json={"account_id": bank})).status_code == 404
    assert await balances(client) == {"Bank": 995, "Cash": 1005}


async def test_export_and_delete_cover_the_new_data(client, other_client, set_today):
    set_today(TODAY)
    bank = await add_account(other_client)
    cash = await add_account(other_client, "Cash")
    goal_id = await add_goal(other_client)
    await contribute(other_client, goal_id, "10")
    await other_client.post("/transfers", json={"from_account_id": bank, "to_account_id": cash, "amount": "5", "date": "2026-01-10"})
    await add_account(client, "Keep")

    data = (await other_client.get("/account/export")).json()
    assert [len(data[t]) for t in ("accounts", "transfers", "goals", "goal_contributions")] == [2, 1, 1, 1]

    res = await other_client.request("DELETE", "/account", json={"confirm": "DELETE"})
    assert res.status_code == 204, res.text
    assert await balances(client) == {"Keep": 1000}
