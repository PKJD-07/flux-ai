"""Marking lessons as done."""
from app.api import learn
from tests.test_isolation import new_user


async def mark(client, slug, done=True):
    return await client.post("/learn/done", json={"slug": slug, "done": done})


async def done(client):
    return (await client.get("/learn/done")).json()


async def test_mark_and_unmark_a_lesson(client):
    assert await done(client) == []
    assert (await mark(client, "emergency-fund")).status_code == 204
    assert (await mark(client, "emergency-fund")).status_code == 204  # twice is fine
    assert await done(client) == ["emergency-fund"]
    assert (await mark(client, "emergency-fund", False)).status_code == 204
    assert await done(client) == []


async def test_a_slug_must_look_like_a_file_name(client):
    for slug in ("", "../x", "Has Spaces", "a" * 61):
        assert (await mark(client, slug)).status_code == 422


async def test_there_is_a_limit_per_user(client, monkeypatch):
    monkeypatch.setattr(learn, "MAX_DONE", 1)
    assert (await mark(client, "one")).status_code == 204
    assert (await mark(client, "two")).status_code == 400


async def test_one_user_cannot_see_or_change_another_users_marks(make_client):
    a = await new_user(make_client, "learner-a")
    b = await new_user(make_client, "learner-b")
    await mark(a, "subscriptions")
    assert await done(b) == []
    await mark(b, "subscriptions", False)
    assert await done(a) == ["subscriptions"]
    export = (await b.get("/account/export")).json()
    assert export["lessons_done"] == []
