"""Two users, A and B. B must never see or change anything of A's."""
import json

import pytest_asyncio

from app.config import get_settings
from app.database import SessionLocal
from app.services.auth import sign_in
from tests.test_api import add_transaction, category_id

MISSING_ID = "11111111-1111-1111-1111-111111111111"

# Every route with an id in its path, and a valid body where one is needed
ID_ROUTES = [
    ("GET", "/transactions/{tx_id}", None),
    ("PATCH", "/transactions/{tx_id}", {"amount": "1"}),
    ("PATCH", "/transactions/{tx_id}?scope=future", {"amount": "1"}),
    ("DELETE", "/transactions/{tx_id}", None),
    ("DELETE", "/transactions/{tx_id}?scope=future", None),
    ("DELETE", "/transactions/{tx_id}/permanent", None),
    ("POST", "/transactions/{tx_id}/restore", None),
    ("POST", "/transactions/{tx_id}/pause", None),
    ("POST", "/transactions/{tx_id}/resume", None),
    ("PATCH", "/categories/{category_id}", {"name": "Mine now"}),
    ("DELETE", "/categories/{category_id}", None),
    ("POST", "/categories/{category_id}/restore", None),
    ("GET", "/budgets/{budget_id}", None),
    ("PATCH", "/budgets/{budget_id}", {"monthly_limit": "1"}),
    ("DELETE", "/budgets/{budget_id}", None),
    ("POST", "/budgets/{budget_id}/restore", None),
    ("GET", "/receipts/{receipt_id}", None),
    ("DELETE", "/receipts/{receipt_id}", None),
    ("GET", "/receipts/transaction/{transaction_id}", None),
    ("PATCH", "/accounts/{account_id}", {"name": "Mine now"}),
    ("DELETE", "/accounts/{account_id}", None),
    ("DELETE", "/transfers/{transfer_id}", None),
    ("PATCH", "/goals/{goal_id}", {"name": "Mine now"}),
    ("DELETE", "/goals/{goal_id}", None),
    ("GET", "/goals/{goal_id}/contributions", None),
    ("POST", "/goals/{goal_id}/contributions", {"amount": "1", "date": "2026-08-10"}),
]


async def new_user(make_client, sub):
    async with SessionLocal() as db:
        claims = {"sub": sub, "email": f"{sub}@example.com", "name": sub}
        user = await sign_in(db, claims, confirm_adult=True)
        await db.commit()
    return make_client(user.id)


@pytest_asyncio.fixture
async def users(make_client, monkeypatch, tmp_path):
    monkeypatch.setattr(get_settings(), "receipts_enabled", True)
    monkeypatch.setattr(get_settings(), "receipts_dir", str(tmp_path))
    return await new_user(make_client, "user-a"), await new_user(make_client, "user-b")


@pytest_asyncio.fixture
async def a_data(users):
    """Everything user A owns that has an id."""
    a, _ = users
    res = await a.post("/categories", json={"name": "A secret category"})
    category = res.json()["id"]
    tx = await add_transaction(a, category, description="A private lunch")
    series = await add_transaction(
        a, category, description="A private rent", is_recurring=True, recurring_frequency="monthly"
    )
    res = await a.post("/budgets", json={"category_id": category, "monthly_limit": "987.65", "month": 8, "year": 2026})
    budget = res.json()["id"]
    res = await a.post(
        "/receipts", data={"transaction_id": tx["id"]}, files={"file": ("a.png", b"png", "image/png")}
    )
    receipt = res.json()["id"]
    opening = {"type": "cash", "opening_balance": "10", "opening_date": "2026-01-01"}
    account = (await a.post("/accounts", json={"name": "A private wallet", **opening})).json()["id"]
    second = (await a.post("/accounts", json={"name": "A private jar", **opening})).json()["id"]
    res = await a.post(
        "/transfers", json={"from_account_id": account, "to_account_id": second, "amount": "1", "date": "2026-08-10"}
    )
    transfer = res.json()["id"]
    res = await a.post(
        "/goals",
        json={"name": "A private trip", "icon": "✈", "target_amount": "10", "target_date": "2027-01-01",
              "monthly_contribution": "0"},
    )
    return {
        "account_id": account, "transfer_id": transfer, "goal_id": res.json()["id"],
        "category_id": category, "tx_id": tx["id"], "series_id": series["id"],
        "budget_id": budget, "receipt_id": receipt, "transaction_id": tx["id"],
    }


async def everything(client):
    res = await client.get("/account/export")
    assert res.status_code == 200, res.text
    return res.json()


async def test_b_gets_404_for_every_one_of_a_ids(users, a_data):
    a, b = users
    before = await everything(a)

    for method, path, body in ID_ROUTES:
        for ids in (a_data, {**a_data, "tx_id": a_data["series_id"]}):
            url = path.format(**ids)
            res = await b.request(method, url, json=body)
            assert res.status_code == 404, f"B: {method} {url} gave {res.status_code} {res.text}"

    res = await b.post(
        "/receipts", data={"transaction_id": a_data["tx_id"]}, files={"file": ("b.png", b"png", "image/png")}
    )
    assert res.status_code == 404
    assert await everything(a) == before  # nothing was touched


def test_the_list_above_covers_every_id_route():
    from app.main import app

    in_app = {
        (method.upper(), path.removeprefix("/api/v1"))
        for path, methods in app.openapi()["paths"].items() if "{" in path
        for method in methods
    }
    assert in_app == {(method, path.split("?")[0]) for method, path, _ in ID_ROUTES}


async def test_every_route_needs_a_session(make_client):
    from app.main import app

    client = make_client(user_id=None)
    public = {"/api/v1/auth/google", "/health", "/api/v1/health"}
    checked = 0
    for path, methods in app.openapi()["paths"].items():
        if path in public:
            continue
        url = path.removeprefix("/api/v1")
        names = ("tx_id", "category_id", "budget_id", "receipt_id", "transaction_id")
        for name in names + ("account_id", "transfer_id", "goal_id"):
            url = url.replace("{%s}" % name, MISSING_ID)
        for method in methods:
            res = await client.request(method.upper(), url)
            assert res.status_code == 401, f"{method} {path} gave {res.status_code}"
            checked += 1
    assert checked > 35


async def test_b_cannot_create_anything_with_a_category(users, a_data):
    a, b = users
    theirs = a_data["category_id"]
    mine = await category_id(b, "Food")
    tx = await add_transaction(b, mine)
    series = await add_transaction(b, mine, is_recurring=True, recurring_frequency="monthly")
    base = {"amount": "1", "type": "expense", "date": "2026-08-10"}
    budget = {"category_id": theirs, "monthly_limit": "1", "month": 8, "year": 2026}

    for method, url, body in (
        ("POST", "/transactions", {**base, "category_id": theirs}),
        ("PATCH", f"/transactions/{tx['id']}", {"category_id": theirs}),
        ("PATCH", f"/transactions/{series['id']}?scope=future", {"category_id": theirs}),
        ("POST", "/budgets", budget),  # the same month as A's budget must not overwrite it
        ("POST", "/categories", {"name": "Child", "parent_category_id": theirs}),
        ("PATCH", f"/categories/{mine}", {"parent_category_id": theirs}),
    ):
        res = await b.request(method, url, json=body)
        assert res.status_code == 404, f"{method} {url} gave {res.status_code} {res.text}"

    assert (await b.get("/budgets?month=8&year=2026")).json() == []
    kept = (await a.get(f"/budgets/{a_data['budget_id']}")).json()
    assert kept["monthly_limit"] == "987.6500"


async def test_b_lists_and_totals_hold_nothing_of_a(users, a_data):
    _, b = users
    theirs = a_data["category_id"]
    for url in (
        "/categories?include_deleted=true",
        "/transactions?include_deleted=true",
        f"/transactions?category_id={theirs}",
        "/transactions/trash",
        "/transactions/recurring-series",
        "/budgets?month=8&year=2026",
        "/dashboard/summary?month=8&year=2026",
        "/dashboard/spending-by-category?month=8&year=2026",
        "/dashboard/spending-by-top-category?month=8&year=2026",
        "/dashboard/spending-trend",
        "/dashboard/compare?month1=7&year1=2026&month2=8&year2=2026",
        "/dashboard/budget-progress?month=8&year=2026",
        "/ai/insights?month=8&year=2026",
        "/accounts",
        "/transfers",
        "/goals",
        "/import-export/export/csv",
        f"/import-export/export/csv?category_id={theirs}",
        "/account/export",
    ):
        res = await b.get(url)
        assert res.status_code == 200, f"{url}: {res.text}"
        for secret in ("A secret category", "A private", "250.5", "987.65", theirs, a_data["tx_id"]):
            assert secret not in res.text, f"{url} leaked {secret}"


async def test_b_importing_a_category_name_stays_in_b_account(users, a_data):
    _, b = users
    csv_text = "date,amount,type,category\n2026-08-01,5,expense,A secret category\n"
    mapping = {"date": "date", "amount": "amount", "type": "type", "category": "category"}
    res = await b.post(
        "/import-export/import/csv/confirm",
        files={"file": ("a.csv", csv_text, "text/csv")},
        data={"mapping": json.dumps(mapping)},
    )
    assert res.json()["inserted"] == 1, res.text
    row = (await b.get("/transactions")).json()["rows"][0]
    assert row["category_id"] == await category_id(b, "Other")


async def test_receipt_routes_are_off_by_default(client):
    assert get_settings().receipts_enabled is False
    for method, url in (("GET", f"/receipts/{MISSING_ID}"), ("DELETE", f"/receipts/{MISSING_ID}")):
        res = await client.request(method, url)
        assert (res.status_code, res.json()["detail"]) == (404, "Not found")
    res = await client.post(
        "/receipts", data={"transaction_id": MISSING_ID}, files={"file": ("a.png", b"png", "image/png")}
    )
    assert res.status_code == 404
