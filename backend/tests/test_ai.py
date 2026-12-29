"""Ask Flux and the insights, with a fake AI provider."""
import json
from datetime import date
from decimal import Decimal

import httpx
import openai
import pytest

from app.config import get_settings
from app.services.ai_check import clean, invented_figures
from tests.test_api import add_transaction, category_id
from tests.test_fixes import fake_ai
from tests.test_isolation import new_user

REQUEST = httpx.Request("POST", "https://ai.test/chat/completions")


def timeout():
    return openai.APITimeoutError(request=REQUEST)


def rate_limit():
    return openai.RateLimitError("slow down", response=httpx.Response(429, request=REQUEST), body=None)


async def ask(client, question="How much did I spend on food last month?", history=None, month=12):
    body = {"question": question, "context_month": month, "context_year": 2026, "history": history or []}
    res = await client.post("/ai/ask", json=body)
    assert res.status_code == 200, res.text
    return res.json()


def sent(call) -> str:
    return json.dumps(call["messages"], ensure_ascii=False)


@pytest.fixture
def december(set_today):
    set_today(date(2026, 12, 26))


async def spend(client, name, amount, day, **extra):
    return await add_transaction(client, await category_id(client, name), amount=amount, date=day, **extra)


async def food_history(client):
    """Food: ₹3,900 in November and ₹5,500 in December. Salary both months."""
    salary = await category_id(client, "Salary")
    for month in ("11", "12"):
        await add_transaction(client, salary, type="income", amount="45000", date=f"2026-{month}-01")
    await spend(client, "Food", "3900", "2026-11-05", description="SECRET-DESCRIPTION", notes="SECRET-NOTE")
    await spend(client, "Food", "5500", "2026-12-05")


async def budget(client, name, limit, month=12):
    body = {"category_id": await category_id(client, name), "monthly_limit": limit, "month": month, "year": 2026}
    assert (await client.post("/budgets", json=body)).status_code == 201


# The check itself

DATA = {"spent": "₹1,23,456.00", "used": "91.7%", "category": "Fund 5000", "due": "3 January 2027"}


@pytest.mark.parametrize("text", [
    "You spent ₹1,23,456.00.",
    "You spent ₹1,23,456, which is 91.7% of it.",
    "Rs. 123456 gone, about 92 percent.",
    "Over the last 6 months, in 2026, on 3 January 2027.",
    "Your Fund 5000 goal is fine.",
])
def test_figures_from_the_data_pass(text):
    assert invented_figures(text, DATA, ["Fund 5000"]) == []


@pytest.mark.parametrize("text", [
    "You spent ₹1,23,457.",
    "You spent ₹1.2 lakh.",
    "That is 90% of it.",
    "You spent 4500 on food.",
    "Save five thousand a month.",
    "You could save ₹5000.",  # a number inside a category name is not a figure
    "You spent ₹91.7.",  # a percentage is not an amount
])
def test_invented_figures_are_caught(text):
    assert invented_figures(text, DATA, ["Fund 5000"]) != []


LOSS_DATA = {
    "savings": "-₹8,000.00", "rate": "-12.5%", "goal": "Fund ₹70000", "due": "3 January 2027",
}


@pytest.mark.parametrize("text", [
    "Your savings are -₹8,000.00, a rate of -12.5%.",
    "You overspent by ₹8,000.",
    "Your Fund ₹70,000 goal is due on January 3, 2027.",
])
def test_losses_names_and_dates_that_are_right(text):
    assert invented_figures(text, LOSS_DATA, ["Fund ₹70000"]) == []


@pytest.mark.parametrize("text", [
    "You saved ₹8,000.",  # it was a loss
    "A savings rate of 12.5%.",
    "You spent 2050 rupees on food.",
    "You spent about 1950 on food.",
    "Try saving 50 rupees a day.",
    "Cut it by a thousand rupees.",
    "It is up thirteen percent.",
    "Your spending doubled.",
    "It is due on 13 January 2027.",
    "It is due on 3 March 2027.",
])
def test_more_invented_figures_are_caught(text):
    assert invented_figures(text, LOSS_DATA, ["Fund ₹70000"]) != []


@pytest.mark.parametrize("plain, wrong", [
    ("Food is up 41.0% to ₹5,500.00 from ₹3,900.00.", "Food fell 41.0% to ₹5,500.00 from ₹3,900.00."),
    ("Food is up 41.0% to ₹5,500.00 from ₹3,900.00.", "Food is up 41.0% to ₹3,900.00 from ₹5,500.00."),
    ("Food is due on 3 January 2027.", "Food is due on 13 January 2027."),
])
def test_a_rewording_cannot_turn_a_sentence_round(plain, wrong):
    from app.services.insights import keeps_the_facts

    insight = {"description": plain, "name": "Food"}
    assert keeps_the_facts(plain, insight)
    assert not keeps_the_facts(wrong, insight)


async def test_our_own_answer_keeps_to_the_month_asked_about(client, december):
    await food_history(client)
    reply = await ask(client, "How much did I save last month?")
    assert "November 2026" in reply["answer"] and "December" not in reply["answer"]
    assert "₹3,900" in reply["answer"] and "₹5,500" not in reply["answer"]


def test_amounts_get_indian_commas():
    assert clean("Rs 123456.50, **then** ₹\u202f45,000.") == "₹1,23,456.50, then ₹45,000."


# Asking

async def test_a_correct_answer_is_kept_and_nothing_private_is_sent(client, december, monkeypatch):
    await food_history(client)
    calls = fake_ai(monkeypatch, ["You spent ₹3900 on food in November 2026."])
    reply = await ask(client)
    assert reply == {"answer": "You spent ₹3,900 on food in November 2026.", "source": "ai", "notice": None}
    assert len(calls) == 1
    text = sent(calls[0])
    assert "₹3,900" in text and "₹5,500" in text and "41.0%" in text  # the app did the maths
    for private in ("SECRET-DESCRIPTION", "SECRET-NOTE", "@"):
        assert private not in text


async def test_an_invented_number_is_retried_once(client, december, monkeypatch):
    await food_history(client)
    calls = fake_ai(monkeypatch, ["You spent ₹4,000.", "You spent ₹3,900."])
    assert (await ask(client))["answer"] == "You spent ₹3,900."
    assert len(calls) == 2 and "₹4,000" in calls[1]["messages"][-1]["content"]


async def test_two_invented_numbers_fall_back_to_our_own_answer(client, december, monkeypatch):
    await food_history(client)
    calls = fake_ai(monkeypatch, ["You spent ₹4,000.", "You spent ₹4,100.", "You spent ₹3,900."])
    reply = await ask(client)
    assert reply["source"] == "app" and reply["notice"]
    assert reply["answer"] == "You spent ₹3,900 on Food in November 2026."
    assert len(calls) == 2
    assert (await ask(client))["answer"] == "You spent ₹3,900."  # the fallback was not cached


async def test_a_timeout_is_retried_once_then_answered_by_the_app(client, december, monkeypatch):
    await food_history(client)
    calls = fake_ai(monkeypatch, [timeout(), timeout(), "unused"])
    reply = await ask(client)
    assert reply["source"] == "app" and "not answering" in reply["notice"] and "₹3,900" in reply["answer"]
    assert len(calls) == 2
    usage = (await client.get("/account/export")).json()["ai_usage"]
    assert [u["count"] for u in usage] == [1]  # the retry is not taken from the user


async def test_a_retry_that_works_gives_the_ai_answer(client, december, monkeypatch):
    await food_history(client)
    fake_ai(monkeypatch, [timeout(), "You spent ₹3,900."])
    assert (await ask(client))["source"] == "ai"


async def test_a_provider_limit_is_explained_and_not_retried(client, december, monkeypatch):
    await food_history(client)
    calls = fake_ai(monkeypatch, [rate_limit(), "unused"])
    reply = await ask(client)
    assert reply["source"] == "app" and "limit" in reply["notice"] and "₹3,900" in reply["answer"]
    assert len(calls) == 1


async def test_without_a_key_everything_still_works(client, december):
    await food_history(client)
    await budget(client, "Food", "6000")
    reply = await ask(client, "Am I over budget anywhere?")
    assert reply["source"] == "app" and "not switched on" in reply["notice"]
    assert "Food: ₹5,500 of ₹6,000 (91.6%)" in reply["answer"]
    insights = (await client.get("/ai/insights?month=12&year=2026")).json()
    assert insights[0]["type"] == "budget_warning"
    assert (await client.get("/dashboard/overview?month=12&year=2026")).status_code == 200


async def test_no_records_means_no_ai_call(client, december, monkeypatch):
    calls = fake_ai(monkeypatch, ["unused"])
    reply = await ask(client)
    assert reply["source"] == "app" and "don't have any figures" in reply["answer"]
    assert calls == []
    assert (await client.get("/ai/suggestions?month=12&year=2026")).json() == []


async def test_only_the_last_three_exchanges_are_taken(client, december, monkeypatch):
    await food_history(client)
    calls = fake_ai(monkeypatch, ["Yes."])
    turns = [{"question": f"question {n}", "answer": f"answer {n}"} for n in range(3)]
    await ask(client, "And before that?", turns)
    assert [m["content"] for m in calls[0]["messages"][1:-1]] == [
        "question 0", "answer 0", "question 1", "answer 1", "question 2", "answer 2",
    ]
    body = {"question": "x", "context_month": 12, "context_year": 2026, "history": turns + turns[:1]}
    assert (await client.post("/ai/ask", json=body)).status_code == 422


async def test_the_model_and_address_come_from_config(client, december, monkeypatch):
    await food_history(client)
    calls = fake_ai(monkeypatch, ["Yes.", "Yes."])
    await ask(client, "one")
    assert calls[0]["model"] == "openai/gpt-oss-120b"
    monkeypatch.setattr(get_settings(), "ai_model", "another-model")
    await ask(client, "two")
    assert calls[1]["model"] == "another-model" and "reasoning_effort" not in calls[1]


async def test_free_gemini_is_only_for_the_demo_user(make_client, december, monkeypatch):
    calls = fake_ai(monkeypatch, ["Yes."] * 4)
    monkeypatch.setattr(get_settings(), "ai_provider", "gemini")
    person = await new_user(make_client, "person")
    demo = await new_user(make_client, "demo")
    for client in (person, demo):
        await food_history(client)

    assert (await ask(person))["source"] == "app"
    await person.get("/ai/insights?month=12&year=2026")
    assert calls == []
    assert (await ask(demo))["source"] == "ai"
    assert calls[0]["model"] == "gemini-3.5-flash-lite"

    monkeypatch.setattr(get_settings(), "ai_gemini_paid", True)
    assert (await ask(person))["source"] == "ai"


async def test_one_user_never_sees_another_users_figures(make_client, december, monkeypatch):
    a, b = await new_user(make_client, "a"), await new_user(make_client, "b")
    await food_history(a)
    await spend(b, "Travel", "777", "2026-12-02")
    calls = fake_ai(monkeypatch, ["Yes."])
    await ask(b)
    assert "₹777" in sent(calls[0]) and "₹5,500" not in sent(calls[0])


# Insights

async def insights(client, month=12):
    return (await client.get(f"/ai/insights?month={month}&year=2026")).json()


def of_type(found, kind):
    return [i for i in found if i["type"] == kind]


async def test_category_rise_needs_more_than_a_quarter(client, december):
    for name, now in (("Food", "1260"), ("Travel", "1250")):
        await spend(client, name, "1000", "2026-11-05")
        await spend(client, name, now, "2026-12-05")
    rises = of_type(await insights(client), "category")
    assert [i["title"] for i in rises] == ["Spending up: Food"]
    assert "up 26.0% from ₹1,000" in rises[0]["description"]


async def test_savings_rate_compares_finished_months(client, december):
    salary = await category_id(client, "Salary")
    for month, spent in (("10", "900"), ("11", "500"), ("12", "10")):
        await add_transaction(client, salary, type="income", amount="1000", date=f"2026-{month}-01")
        await spend(client, "Food", spent, f"2026-{month}-02")
    [change] = of_type(await insights(client), "savings")
    assert change["description"] == "Your savings rate rose from 10.0% in October 2026 to 50.0% in November 2026."


async def test_goals_behind_and_large_payments_show_in_the_current_month_only(client, december):
    await spend(client, "Housing", "12000", "2026-12-03", is_recurring=True, recurring_frequency="monthly")
    res = await client.post("/goals", json={
        "name": "Emergency fund", "icon": "x", "target_amount": "100000",
        "target_date": "2027-10-01", "monthly_contribution": "5000",
    })
    assert res.status_code == 201, res.text

    found = await insights(client)
    assert [i["type"] for i in found] == ["goal", "payment"]
    assert "₹12,000 is due on 3 January 2027" in found[1]["description"]
    assert of_type(await insights(client, month=11), "goal") == []
    assert "What payments are coming up?" in (await client.get("/ai/suggestions?month=12&year=2026")).json()


async def test_insight_wording_is_kept_only_when_the_figures_are(client, december, monkeypatch):
    await food_history(client)
    await budget(client, "Food", "5000")
    plain = [i["description"] for i in await insights(client)]
    assert len(plain) == 2

    reworded = f"Heads up! {plain[0]}"
    wrong = "Food is up 50% to ₹5,500.00 from ₹3,900.00."
    calls = fake_ai(monkeypatch, [json.dumps({"sentences": [reworded, wrong]})])
    phrased = await insights(client)
    assert [i["description"] for i in phrased] == [reworded, plain[1]]
    assert [i["ai"] for i in phrased] == [True, False]  # only what the AI wrote
    assert len(calls) == 1


@pytest.mark.parametrize("reply", ["not json", '{"sentences": []}', timeout(), rate_limit()])
async def test_insights_fall_back_to_the_plain_sentences(client, december, monkeypatch, reply):
    await food_history(client)
    plain = await insights(client)
    fake_ai(monkeypatch, [reply, reply])
    assert await insights(client) == plain
    assert not any(i["ai"] for i in plain)


def test_a_payment_under_a_fifth_of_monthly_spending_is_not_an_insight():
    from app.services.ai_data import Figures
    from app.services.insights import find_insights

    month = {"year": 2026, "month": 12, "income": Decimal(0), "expenses": Decimal(1000), "net": Decimal(-1000)}
    payment = {"category": "Bills", "amount": Decimal("199"), "date": date(2027, 1, 3)}
    figures = Figures(12, 2026, True, [month] * 6, [], [], [], [payment])
    assert find_insights(figures) == []
    payment["amount"] = Decimal("200")
    assert [i["type"] for i in find_insights(figures)] == ["payment"]
