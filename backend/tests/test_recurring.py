"""Recurring series: real app, real test database. "Today" is frozen per test."""
from datetime import date

from sqlalchemy import select

from app.database import SessionLocal
from app.models.transaction import Transaction
from app.tasks.recurring_generator import top_up_all
from tests.test_api import add_transaction, category_id

START = date(2027, 1, 10)


async def all_rows():
    """Every stored transaction, including upcoming and trashed ones."""
    async with SessionLocal() as db:
        return list((await db.execute(select(Transaction).order_by(Transaction.date))).scalars())


async def add_series(client, frequency="monthly", day=START, **extra):
    food = await category_id(client, "Food")
    return await add_transaction(
        client, food, date=day.isoformat(), is_recurring=True, recurring_frequency=frequency, **extra
    )


async def series_list(client):
    res = await client.get("/transactions/recurring-series")
    assert res.status_code == 200, res.text
    return res.json()


async def test_frequency_is_dropped_or_required(client):
    food = await category_id(client, "Food")
    tx = await add_transaction(client, food, is_recurring=False, recurring_frequency="monthly")
    assert tx["recurring_frequency"] is None
    await top_up_all()
    assert len(await all_rows()) == 1

    res = await client.post("/transactions", json={
        "amount": "1", "type": "expense", "category_id": food, "date": "2027-01-10", "is_recurring": True,
    })
    assert res.status_code == 422, res.text


async def test_job_run_five_times_gives_the_same_rows(client, set_today):
    set_today(START)
    await add_series(client)
    counts = []
    for _ in range(5):
        await top_up_all()
        counts.append(len(await all_rows()))
    assert counts == [13] * 5  # the first one plus 12 months ahead

    set_today(date(2027, 2, 10))  # a month later exactly one more is due
    await top_up_all()
    assert len(await all_rows()) == 14


async def test_moved_occurrence_is_not_created_again(client, set_today):
    set_today(START)
    await add_series(client)
    await top_up_all()
    second = (await all_rows())[1]

    res = await client.patch(f"/transactions/{second.id}", json={"date": "2027-02-14"})
    assert res.status_code == 200, res.text
    await top_up_all()

    rows = await all_rows()
    assert len(rows) == 13
    assert date(2027, 2, 10) not in [r.date for r in rows]


async def test_deleting_a_series_stops_it_and_keeps_the_past(client, set_today):
    set_today(START)
    first = await add_series(client)
    await top_up_all()
    set_today(date(2027, 3, 15))
    child = (await all_rows())[1]

    res = await client.delete(f"/transactions/{child.id}?scope=future")
    assert res.status_code == 204, res.text
    await top_up_all()
    set_today(date(2027, 6, 1))
    await top_up_all()

    rows = await all_rows()
    assert [r.date for r in rows] == [START, date(2027, 2, 10), date(2027, 3, 10)]
    assert all(r.deleted_at is None for r in rows)
    assert await series_list(client) == []
    assert (await client.get(f"/transactions/{first['id']}")).status_code == 200


async def test_every_frequency(client, set_today):
    set_today(START)
    expected = {
        "weekly": date(2027, 1, 17),
        "monthly": date(2027, 2, 10),
        "quarterly": date(2027, 4, 10),
        "yearly": date(2028, 1, 10),
    }
    ids = {name: (await add_series(client, name))["id"] for name in expected}
    await top_up_all()

    rows = await all_rows()
    for name, second in expected.items():
        assert min(r.date for r in rows if r.recurring_parent_id == ids[name]) == second, name
    assert len([r for r in rows if r.recurring_parent_id == ids["quarterly"]]) == 4


async def test_dates_are_counted_from_the_start_date(client, set_today):
    set_today(date(2027, 1, 31))
    await add_series(client, day=date(2027, 1, 31))
    await top_up_all()
    dates = [r.date for r in await all_rows()]
    assert dates[:4] == [date(2027, 1, 31), date(2027, 2, 28), date(2027, 3, 31), date(2027, 4, 30)]


async def test_pause_and_resume(client, set_today):
    set_today(START)
    series_id = (await add_series(client))["id"]
    await top_up_all()
    set_today(date(2027, 2, 20))

    res = await client.post(f"/transactions/{series_id}/pause")
    assert res.status_code == 204, res.text
    await top_up_all()
    assert [r.date for r in await all_rows()] == [START, date(2027, 2, 10)]
    assert (await series_list(client))[0]["paused"] is True

    set_today(date(2027, 5, 20))
    res = await client.post(f"/transactions/{series_id}/resume")
    assert res.status_code == 204, res.text
    dates = [r.date for r in await all_rows()]
    # March, April and May fell in the pause and stay empty
    assert dates[:3] == [START, date(2027, 2, 10), date(2027, 6, 10)]
    assert (await series_list(client))[0]["paused"] is False


async def test_editing_a_series_changes_only_the_future(client, set_today):
    set_today(START)
    series_id = (await add_series(client))["id"]
    await top_up_all()
    set_today(date(2027, 2, 20))
    travel = await category_id(client, "Travel")

    res = await client.patch(
        f"/transactions/{series_id}?scope=future",
        json={"amount": "999", "category_id": travel, "description": "Rent"},
    )
    assert res.status_code == 200, res.text
    set_today(date(2027, 4, 20))
    await top_up_all()  # rows created later use the new values too

    for row in await all_rows():
        old = row.date <= date(2027, 2, 20)
        assert (str(row.amount), row.description) == (("250.5000", "Lunch") if old else ("999.0000", "Rent")), row.date
    series = (await series_list(client))[0]
    assert (series["amount"], series["category_id"]) == ("999.0000", travel)


async def test_loading_the_app_tops_up_once_a_day(client, set_today):
    set_today(START)
    await add_series(client)
    set_today(date(2027, 3, 1))

    res = await client.post("/transactions/recurring/top-up")
    assert res.status_code == 200, res.text
    assert res.json()["created"] > 0
    assert (await client.post("/transactions/recurring/top-up")).json()["created"] == 0


async def test_upcoming_rows_do_not_count_until_their_date(client, set_today):
    set_today(START)
    food = await category_id(client, "Food")
    await client.post("/budgets", json={"category_id": food, "monthly_limit": "1000", "month": 2, "year": 2027})
    await add_series(client)
    await top_up_all()

    async def seen():
        summary = (await client.get("/dashboard/summary?month=2&year=2027")).json()
        by_category = (await client.get("/dashboard/spending-by-category?month=2&year=2027")).json()
        budget = (await client.get("/budgets?month=2&year=2027")).json()[0]
        export = (await client.get("/import-export/export/csv")).text
        total = (await client.get("/transactions")).json()["total"]
        return float(summary["expenses"]), len(by_category), float(budget["spent"]), len(export.strip().splitlines()) - 1, total

    assert await seen() == (0, 0, 0, 1, 1)
    upcoming = (await series_list(client))[0]["upcoming"]
    assert (len(upcoming), upcoming[0]["date"]) == (12, "2027-02-10")

    set_today(date(2027, 2, 10))
    assert await seen() == (250.5, 1, 250.5, 2, 2)
