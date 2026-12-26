import hashlib
import json
import logging
from datetime import datetime, timedelta, timezone
from sqlalchemy import select, delete
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from openai import AsyncOpenAI

from app.config import get_settings
from app.models.ai_cache import AIInsightCache
from app.services.aggregation import (
    get_monthly_summary,
    get_spending_by_category,
    get_spending_by_top_category,
)
from app.services.budgets import compute_budget_progress
from app.services.ai_limits import AILimitReached, count_ai_call

logger = logging.getLogger(__name__)
MAX_PHRASED = 5


def _groq_client(api_key: str):
    # No silent retries: each request we make is one request counted
    return AsyncOpenAI(api_key=api_key, base_url="https://api.groq.com/openai/v1", max_retries=0, timeout=20)


def _cache_key(user_id: str, query_type: str, params: dict) -> tuple[str, str, str]:
    h = hashlib.sha256(json.dumps(params, sort_keys=True).encode()).hexdigest()
    return user_id, query_type, h


async def get_cached_or_compute(
    db: AsyncSession,
    user_id: str,
    query_type: str,
    params: dict,
    compute_fn,
):
    _, _, h = _cache_key(user_id, query_type, params)

    row = (
        await db.execute(
            select(AIInsightCache).where(
                AIInsightCache.user_id == user_id,
                AIInsightCache.query_type == query_type,
                AIInsightCache.query_hash == h,
            )
        )
    ).scalar_one_or_none()

    if row and row.expires_at > datetime.now(timezone.utc):
        return json.loads(row.response_text)

    result = await compute_fn()  # an error raises here, so it is never cached

    # Changed data makes a new key, so clear out entries that have run out
    await db.execute(
        delete(AIInsightCache).where(
            AIInsightCache.user_id == user_id,
            AIInsightCache.query_hash != h,
            AIInsightCache.expires_at < datetime.now(timezone.utc),
        )
    )

    # Two requests can get here together, so insert or overwrite in one statement
    entry = {
        "response_text": json.dumps(result),
        "data_snapshot": params,
        "expires_at": datetime.now(timezone.utc) + timedelta(days=1),
    }
    await db.execute(
        insert(AIInsightCache)
        .values(user_id=user_id, query_type=query_type, query_hash=h, **entry)
        .on_conflict_do_update(constraint="uq_ai_cache_user_type_hash", set_=entry)
    )

    return result


async def ask_flux(
    db: AsyncSession,
    user_id: str,
    question: str,
    month: int,
    year: int,
) -> str:
    summary = await get_monthly_summary(db, user_id, month, year)
    by_cat = await get_spending_by_category(db, user_id, month, year)

    snapshot = {
        "summary": {k: str(v) for k, v in summary.items()},
        "by_category": [
            {"category": r["category"], "total": str(r["total"])} for r in by_cat
        ],
    }

    settings = get_settings()
    if not settings.groq_api_key:
        return "AI service not configured. Please set GROQ_API_KEY."

    async def _call():
        await count_ai_call(db, user_id)  # only reached when the answer is not cached
        client = _groq_client(settings.groq_api_key)
        resp = await client.chat.completions.create(
            model="llama-3.3-70b-versatile",
            max_tokens=512,
            messages=[
                {
                    "role": "system",
                    "content": (
                        "You are Flux AI, a personal-finance assistant. "
                        "You receive PRE-COMPUTED numbers only. Never do arithmetic. "
                        "Phrase a concise natural-language answer."
                    ),
                },
                {
                    "role": "user",
                    "content": f"Question: {question}\nComputed data (JSON): {json.dumps(snapshot)}",
                },
            ],
        )
        return resp.choices[0].message.content

    # The numbers are part of the key: when they change, so does the answer
    params = {"q": question, "m": month, "y": year, "data": snapshot}
    return await get_cached_or_compute(db, user_id, "ask", params, _call)


async def get_insights(
    db: AsyncSession,
    user_id: str,
    month: int,
    year: int,
) -> list[dict]:
    insights = []

    # 1. Spending insight - top category
    by_cat = await get_spending_by_category(db, user_id, month, year)
    if by_cat:
        top = max(by_cat, key=lambda x: x["total"])
        insights.append(
            {
                "type": "spending",
                "title": f"Top spending: {top['category']}",
                "description": f"You spent \u20b9{top['total']:.2f} on {top['category']} this month.",
                "data": {"category": top["category"], "amount": str(top["total"])},
            }
        )

    # 2. Budget warning insight
    budgets = await compute_budget_progress(db, user_id, month, year)
    for b in budgets:
        if b["status"] in ("warning", "over"):
            spent_pct = (
                b["spent"] / b["monthly_limit"] * 100
                if b["monthly_limit"] > 0
                else 0
            )
            insights.append(
                {
                    "type": "budget_warning",
                    "title": f"Budget {'exceeded' if b['status'] == 'over' else 'near limit'}: {b['category_name']}",
                    "description": f"You've spent {spent_pct:.0f}% of your \u20b9{b['monthly_limit']:.2f} {b['category_name']} budget.",
                    "data": {
                        "category_id": b["category_id"],
                        "spent": str(b["spent"]),
                        "limit": str(b["monthly_limit"]),
                        "status": b["status"],
                    },
                }
            )

    # 3. Positive insight - savings rate
    summary = await get_monthly_summary(db, user_id, month, year)
    if summary["savings_rate"] > 0.2:
        insights.append(
            {
                "type": "positive",
                "title": "Great savings rate!",
                "description": f"You saved {summary['savings_rate'] * 100:.0f}% of your income this month.",
                "data": {
                    "savings_rate": str(summary["savings_rate"]),
                    "savings": str(summary["savings"]),
                },
            }
        )

    settings = get_settings()
    if not settings.groq_api_key or not insights:
        return insights

    async def _phrase():
        # One request for all of them, so a user with many budgets costs no more than anyone else
        await count_ai_call(db, user_id, insights=True)
        chosen = insights[:MAX_PHRASED]
        resp = await _groq_client(settings.groq_api_key).chat.completions.create(
            model="llama-3.3-70b-versatile",
            max_tokens=1024,
            response_format={"type": "json_object"},
            messages=[
                {
                    "role": "system",
                    "content": (
                        "You are Flux AI, a personal-finance assistant. "
                        "Rephrase each sentence in a friendly, conversational tone, "
                        "under 2 sentences each. Keep every number and name. "
                        'Reply with JSON like {"sentences": ["..."]}, in the same order.'
                    ),
                },
                {"role": "user", "content": json.dumps([i["description"] for i in chosen])},
            ],
        )
        sentences = json.loads(resp.choices[0].message.content)["sentences"]
        if len(sentences) != len(chosen) or not all(isinstance(s, str) and s for s in sentences):
            raise ValueError("The AI did not return one sentence for each insight")
        phrased = [{**i, "description": s} for i, s in zip(chosen, sentences)]
        return phrased + insights[MAX_PHRASED:]

    params = {"m": month, "y": year, "insights": insights}
    try:
        return await get_cached_or_compute(db, user_id, "insights", params, _phrase)
    except AILimitReached:
        return insights
    except Exception:
        # The plain sentences are still correct, so show those (and do not cache them)
        logger.exception("Could not phrase insights")
        return insights
