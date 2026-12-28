"""The website's demo shows a saved copy of what the API says about the sample user.

This fails when the API's shape moves away from that copy. To write a new copy:
    set UPDATE_DEMO=1 && pytest tests/test_demo_snapshot.py && set UPDATE_DEMO=
"""
import json
import os
import re
from datetime import date
from pathlib import Path

from sqlalchemy import select

from app.database import SessionLocal
from app.demo import main
from app.models.user import User
from app.services.auth import DEMO_SUB

SNAPSHOT = Path(__file__).resolve().parents[2] / "frontend" / "src" / "demo" / "data.json"
TODAY = date(2026, 12, 26)  # the day the demo is frozen at
PERIOD = {"month": TODAY.month, "year": TODAY.year}
ID = re.compile(r"[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}")

PATHS = (
    "/auth/me", "/categories", "/accounts", "/transfers", "/goals", "/learn/done",
    "/transactions/recurring-series", "/transactions/trash",
)
MONTHLY_PATHS = (
    "/budgets", "/dashboard/overview", "/dashboard/income", "/dashboard/expenses",
    "/dashboard/cash-flow", "/ai/insights", "/ai/suggestions",
)


async def get(client, path, **params):
    res = await client.get(path, params=params)
    assert res.status_code == 200, f"{path}: {res.text}"
    return res.json()


async def take_snapshot(client) -> dict:
    responses = {path: await get(client, path) for path in PATHS}
    for path in MONTHLY_PATHS:
        responses[path] = await get(client, path, **PERIOD)
    responses["/transactions"] = await get(client, "/transactions", page_size=100)
    assert responses["/transactions"]["total"] <= 100, "the demo would be missing rows"
    for goal in responses["/goals"]["goals"]:
        path = f"/goals/{goal['id']}/contributions"
        responses[path] = await get(client, path)

    answers = {}
    for question in responses["/ai/suggestions"]:
        body = {"question": question, "context_month": TODAY.month, "context_year": TODAY.year}
        res = await client.post("/ai/ask", json=body)
        assert res.status_code == 200, res.text
        answers[question] = res.json()["answer"]
    return {**PERIOD, "responses": responses, "answers": answers}


def shape(value):
    """The keys, without the values, so new ids and timestamps do not matter."""
    if isinstance(value, dict):
        return {ID.sub("{id}", k): shape(v) for k, v in value.items()}
    if isinstance(value, list):
        return [shape(value[0])] if value else []
    return None


async def test_the_demo_copy_matches_the_api(make_client, set_today, capsys):
    set_today(TODAY)
    await main()
    async with SessionLocal() as db:
        user_id = (await db.execute(select(User.id).where(User.google_sub == DEMO_SUB))).scalar_one()

    fresh = await take_snapshot(make_client(user_id))
    if os.environ.get("UPDATE_DEMO"):
        SNAPSHOT.parent.mkdir(parents=True, exist_ok=True)
        SNAPSHOT.write_text(json.dumps(fresh, indent=1, ensure_ascii=False) + "\n", encoding="utf-8")
    assert SNAPSHOT.exists(), "No demo data yet. See the top of this file."
    assert shape(json.loads(SNAPSHOT.read_text(encoding="utf-8"))) == shape(fresh)
