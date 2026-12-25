"""Edge cases found in review."""
import subprocess
import sys
from datetime import date, timedelta

import httpx
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import engine
from app.dates import today_ist
from app.main import app
from app.tasks.recurring_generator import top_up_all
from tests.test_api import add_transaction, category_id
from tests.test_fixes import new_category, upload
from tests.test_recurring import START, add_series, all_rows, series_list

USER = "00000000-0000-0000-0000-000000000001"


async def migrate(command, revision):
    await engine.dispose()
    subprocess.run([sys.executable, "-m", "alembic", command, revision], check=True)
    await engine.dispose()


async def test_migration_does_not_revive_old_data(client):
    food = await category_id(client, "Food")
    past = today_ist() - timedelta(days=40)
    future = today_ist() + timedelta(days=40)
    one_off, real, trashed = (f"{n}{n}{n}{n}{n}{n}{n}{n}-0000-0000-0000-000000000000" for n in "abc")

    await migrate("downgrade", "0003_add_updated_at")
    try:
        async with engine.begin() as conn:
            async def insert(tx_id, day, recurring, parent=None, deleted=False, label="", order=0):
                await conn.execute(text(
                    "INSERT INTO transactions (id, user_id, amount, type, category_id, date, description, "
                    "is_recurring, recurring_frequency, recurring_parent_id, deleted_at, created_at) VALUES "
                    f"({tx_id}, '{USER}', 1, 'expense', '{food}', '{day}', '{label}', {recurring}, 'monthly', "
                    f"{parent or 'NULL'}, {'now()' if deleted else 'NULL'}, now() + interval '{order} seconds')"
                ))

            # An unticked transaction that the old job repeated
            await insert(f"'{one_off}'", past, False, label="one-off")
            await insert("gen_random_uuid()", future, True, f"'{one_off}'", label="fake")
            # A real series with a deleted and a live row on the same date
            await insert(f"'{real}'", past, True, label="real")
            await insert("gen_random_uuid()", future, True, f"'{real}'", deleted=True, label="old")
            await insert("gen_random_uuid()", future, True, f"'{real}'", label="live", order=1)
            # A series the user deleted, which left rows behind
            await insert(f"'{trashed}'", past, True, deleted=True, label="gone")
            await insert("gen_random_uuid()", future, True, f"'{trashed}'", label="orphan")
    finally:
        await migrate("upgrade", "head")

    assert [s["description"] for s in await series_list(client)] == ["real"]
    rows = {r.description: r for r in await all_rows()}
    assert rows["one-off"].recurring_frequency is None
    assert rows["fake"].deleted_at is not None and rows["orphan"].deleted_at is not None
    assert rows["live"].deleted_at is None and rows["live"].occurrence_date == future


async def test_editing_a_paused_series_does_not_fill_the_pause(client, set_today):
    set_today(START)
    series_id = (await add_series(client))["id"]
    await client.post(f"/transactions/{series_id}/pause")
    set_today(date(2027, 3, 20))
    await client.patch(f"/transactions/{series_id}?scope=future", json={"recurring_frequency": "weekly"})
    set_today(date(2027, 8, 1))
    await client.post(f"/transactions/{series_id}/resume")

    later = [r.date for r in await all_rows() if r.date != START]
    assert min(later) >= date(2027, 8, 1)


async def test_deleting_a_series_twice_keeps_the_past(client, set_today):
    set_today(START)
    first = (await add_series(client))["id"]  # deleted the day it starts, so no other past row
    url = f"/transactions/{first}?scope=future"
    for _ in range(2):
        assert (await client.delete(url)).status_code == 204
    assert [(r.date, r.deleted_at) for r in await all_rows()] == [(START, None)]


async def test_trashed_upcoming_rows_end_with_their_series(client, set_today):
    set_today(START)
    series_id = (await add_series(client))["id"]
    await top_up_all()
    upcoming = (await all_rows())[2]
    await client.delete(f"/transactions/{upcoming.id}")
    await client.delete(f"/transactions/{series_id}?scope=future")

    assert [r.date for r in await all_rows()] == [START]


async def test_deleting_a_category_pauses_its_series(client, set_today):
    set_today(START)
    pets = await new_category(client, "Pets")
    res = await client.post("/transactions", json={
        "amount": "5", "type": "expense", "category_id": pets, "date": START.isoformat(),
        "is_recurring": True, "recurring_frequency": "monthly",
    })
    series_id = res.json()["id"]
    await client.delete(f"/categories/{pets}")

    series = (await series_list(client))[0]
    assert (series["paused"], series["upcoming"]) == (True, [])
    assert (await client.post(f"/transactions/{series_id}/resume")).status_code == 400

    food = await category_id(client, "Food")
    await client.patch(f"/transactions/{series_id}?scope=future", json={"category_id": food})
    assert (await client.post(f"/transactions/{series_id}/resume")).status_code == 204


async def test_a_failed_save_is_not_reported_as_saved(client, monkeypatch):
    food = await category_id(client, "Food")

    async def fail(self):
        raise RuntimeError("database went away")

    monkeypatch.setattr(AsyncSession, "commit", fail)
    transport = httpx.ASGITransport(app=app, raise_app_exceptions=False)
    async with httpx.AsyncClient(transport=transport, base_url="http://test/api/v1") as c:
        body = {"amount": "1", "type": "expense", "category_id": food, "date": "2026-08-10"}
        assert (await c.post("/transactions", json=body)).status_code == 500


async def test_import_rejects_extra_cells_and_matches_categories_by_any_case(client):
    csv_text = "date,type,category,amount\n2026-08-01,expense,food,5\n2026-08-01,expense,Food,1,23,456.50\n"
    res = (await upload(client, csv_text)).json()
    assert res["inserted"] == 1, res
    assert [e["row"] for e in res["errors"]] == [3]
    row = (await client.get("/transactions")).json()["rows"][0]
    assert row["category_id"] == await category_id(client, "Food")


async def test_permanently_deleted_upcoming_payment_stays_deleted(client, set_today):
    set_today(START)
    series_id = (await add_series(client))["id"]
    removed = (await all_rows())[2]
    await client.delete(f"/transactions/{removed.id}")
    assert (await client.delete(f"/transactions/{removed.id}/permanent")).status_code == 204

    await client.post(f"/transactions/{series_id}/pause")
    await client.post(f"/transactions/{series_id}/resume")

    dates = [r.date for r in await all_rows()]
    assert removed.date not in dates and len(dates) == 12


async def test_unticking_recurring_keeps_a_future_first_transaction(client, set_today):
    set_today(START)
    first = (await add_series(client, day=date(2027, 2, 1)))["id"]
    res = await client.patch(f"/transactions/{first}", json={"is_recurring": False})
    assert res.status_code == 200, res.text
    assert [(r.date, r.deleted_at) for r in await all_rows()] == [(date(2027, 2, 1), None)]
    assert await series_list(client) == []


async def test_import_row_numbers_match_the_file(client):
    csv_text = "date,type,amount\n2026-08-01,expense,5\n\nbad,expense,5\n2026-08-02,expense,6\n"
    res = (await upload(client, csv_text)).json()
    assert (res["inserted"], [e["row"] for e in res["errors"]]) == (2, [4])


async def test_export_starts_with_a_bom_for_excel(client):
    res = await client.get("/import-export/export/csv")
    assert res.content.startswith(b"\xef\xbb\xbfdate,")


async def test_same_category_created_at_once_is_a_friendly_error(client, monkeypatch):
    async def passed(db, user_id, name, *args):
        return name  # as if both requests checked before either saved

    monkeypatch.setattr("app.services.categories.check_name", passed)
    res = await client.post("/categories", json={"name": "food"})
    assert res.status_code == 400, res.text
    assert "already exists" in res.json()["detail"]


async def test_import_row_numbers_ignore_line_breaks_inside_a_cell(client):
    csv_text = 'date,type,amount,notes\n2026-08-01,expense,5,"a\nb\nc"\nbad,expense,5,x\n'
    res = (await upload(client, csv_text)).json()
    assert (res["inserted"], [e["row"] for e in res["errors"]]) == (1, [3])
