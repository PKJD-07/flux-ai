import hashlib
import json
from datetime import datetime, timedelta, timezone
from sqlalchemy import select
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

    result = await compute_fn()

    # An expired row is reused: a second one would break the unique constraint
    if row is None:
        row = AIInsightCache(user_id=user_id, query_type=query_type, query_hash=h)
        db.add(row)
    row.response_text = json.dumps(result)
    row.data_snapshot = params
    row.expires_at = datetime.now(timezone.utc) + timedelta(days=1)
    await db.flush()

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

    async def _call():
        settings = get_settings()
        if not settings.groq_api_key:
            return "AI service not configured. Please set GROQ_API_KEY."

        client = AsyncOpenAI(
            api_key=settings.groq_api_key,
            base_url="https://api.groq.com/openai/v1",
        )
        resp = await client.chat.completions.create(
            model="llama-3.3-70b-versatile",
            max_tokens=512,
            messages=[
                {
                    "role": "system",
                    "content": (
                        "You are Flux, a personal-finance assistant. "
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

    return await get_cached_or_compute(
        db, user_id, "ask", {"q": question, "m": month, "y": year}, _call
    )


async def get_insights(
    db: AsyncSession,
    user_id: str,
    month: int,
    year: int,
) -> list[dict]:
    async def _compute():
        insights = []

        # 1. Spending insight - top category
        by_cat = await get_spending_by_category(db, user_id, month, year)
        if by_cat:
            top = max(by_cat, key=lambda x: x["total"])
            insights.append(
                {
                    "type": "spending",
                    "title": f"Top spending: {top['category']}",
                    "description": f"You spent {top['total']} on {top['category']} this month.",
                    "data": {"category": top["category"], "amount": str(top["total"])},
                }
            )

        # 2. Budget warning insight
        budgets = await compute_budget_progress(db, user_id, month, year)
        for b in budgets:
            if b["status"] in ("warning", "over"):
                spent_pct = (
                    float(b["spent"]) / float(b["monthly_limit"]) * 100
                    if b["monthly_limit"] > 0
                    else 0
                )
                insights.append(
                    {
                        "type": "budget_warning",
                        "title": f"Budget {'exceeded' if b['status'] == 'over' else 'near limit'}: {b['category_name']}",
                        "description": f"You've spent {spent_pct:.0f}% of your {b['monthly_limit']} budget.",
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

        # Now phrase each insight through Groq
        settings = get_settings()
        if not settings.groq_api_key:
            return [
                {**insight, "description": insight["description"]}
                for insight in insights
            ]

        client = AsyncOpenAI(
            api_key=settings.groq_api_key,
            base_url="https://api.groq.com/openai/v1",
        )
        phrased = []

        for insight in insights:
            resp = await client.chat.completions.create(
                model="llama-3.3-70b-versatile",
                max_tokens=256,
                messages=[
                    {
                        "role": "system",
                        "content": (
                            "You are Flux, a personal-finance assistant. "
                            "Rephrase this insight in a friendly, conversational tone. "
                            "Keep it under 2 sentences."
                        ),
                    },
                    {"role": "user", "content": insight["description"]},
                ],
            )
            phrased.append({**insight, "description": resp.choices[0].message.content})

        return phrased

    return await get_cached_or_compute(
        db, user_id, "insights", {"m": month, "y": year}, _compute
    )