"""One OpenAI-compatible client for whichever AI provider is set, and the answer cache."""
import hashlib
import json
import logging
from datetime import datetime, timedelta, timezone

from openai import APIConnectionError, APIStatusError, AsyncOpenAI, InternalServerError
from sqlalchemy import select, delete
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import get_settings
from app.models.ai_cache import AIInsightCache
from app.models.user import User
from app.services.auth import DEMO_SUB

logger = logging.getLogger(__name__)

# provider: (base URL, model), used when AI_BASE_URL or AI_MODEL is left blank
PROVIDERS = {
    "groq": ("https://api.groq.com/openai/v1", "openai/gpt-oss-120b"),
    "gemini": ("https://generativelanguage.googleapis.com/v1beta/openai/", "gemini-3.5-flash-lite"),
}
TIMEOUT_SECONDS = 15
MAX_TOKENS = 1500  # reasoning models spend some of this before they answer

LIMIT_MESSAGE = "The AI service has reached its limit for now. Try again in a little while."
UNAVAILABLE_MESSAGE = "The AI service is not answering right now."
NOT_SET_UP_MESSAGE = "AI answers are not switched on."


class AIUnavailable(Exception):
    """The provider could not give an answer. The message is safe to show."""

    def __init__(self, message: str = UNAVAILABLE_MESSAGE):
        super().__init__(message)
        self.message = message


def provider_config() -> tuple[str, str]:
    """(base URL, model) in use."""
    settings = get_settings()
    base_url, model = PROVIDERS.get(settings.ai_provider.strip().lower(), ("", ""))
    return settings.ai_base_url or base_url, settings.ai_model or model


async def ai_available(db: AsyncSession, user_id: str) -> bool:
    """Whether this user's figures may be sent to the provider at all."""
    settings = get_settings()
    base_url, model = provider_config()
    if not settings.ai_api_key or not base_url or not model:
        return False
    # Judged by the address too, so a Google URL under another name is still covered
    google = settings.ai_provider.strip().lower() == "gemini" or "googleapis.com" in base_url
    if google and not settings.ai_gemini_paid:
        return await db.scalar(select(User.google_sub).where(User.id == user_id)) == DEMO_SUB
    return True


async def complete(messages: list[dict], before_retry=None) -> str:
    """One answer from the provider, retried once if it timed out or the server failed.

    `before_retry` is awaited before the second request and can refuse it by returning False.
    """
    settings = get_settings()
    base_url, model = provider_config()
    # The client's own retries are off, so that each request we make can be counted
    client = AsyncOpenAI(api_key=settings.ai_api_key, base_url=base_url, max_retries=0, timeout=TIMEOUT_SECONDS)
    extra = {}
    if "gpt-oss" in model or model.startswith("gemini"):
        extra["reasoning_effort"] = "low"  # other models reject this setting

    try:
        for attempt in (1, 2):
            try:
                response = await client.chat.completions.create(
                    model=model, messages=messages, max_tokens=MAX_TOKENS, **extra
                )
                choice = response.choices[0]
                answer = (choice.message.content or "").strip()
                if not answer or getattr(choice, "finish_reason", None) == "length":  # cut off
                    raise AIUnavailable()
                return answer
            except (APIConnectionError, InternalServerError) as error:  # a timeout is a connection error
                # Only the kind of error: its message can repeat what was sent
                logger.warning("AI request failed: %s", type(error).__name__)
                if attempt == 2 or (before_retry and not await before_retry()):
                    raise AIUnavailable() from None
            except APIStatusError as error:
                logger.warning("AI request refused: status %s", error.status_code)
                if error.status_code in (413, 429):  # too large, or too many
                    raise AIUnavailable(LIMIT_MESSAGE) from None
                raise AIUnavailable() from None
            except AIUnavailable:
                raise
            except Exception as error:  # an odd reply must not break the page
                logger.warning("AI request failed: %s", type(error).__name__)
                raise AIUnavailable() from None
    finally:
        await client.close()


async def get_cached_or_compute(
    db: AsyncSession,
    user_id: str,
    query_type: str,
    params: dict,
    compute_fn,
):
    h = hashlib.sha256(json.dumps(params, sort_keys=True).encode()).hexdigest()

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
