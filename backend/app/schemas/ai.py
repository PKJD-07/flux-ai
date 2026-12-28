from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, Field


# The database cannot store a NUL character
NO_NUL = r"^[^\x00]*$"


class AIExchange(BaseModel):
    question: str = Field(min_length=1, max_length=500, pattern=NO_NUL)
    answer: str = Field(min_length=1, max_length=2000, pattern=NO_NUL)


class AIAskRequest(BaseModel):
    # Capped, so one question cannot eat the free AI quota
    question: str = Field(min_length=1, max_length=500, pattern=NO_NUL)
    context_month: int = Field(ge=1, le=12)
    context_year: int = Field(ge=2000, le=2100)
    # Earlier turns of this chat, oldest first, so follow-ups make sense
    history: list[AIExchange] = Field(default_factory=list, max_length=3)


class AIAskResponse(BaseModel):
    answer: str
    source: Literal["ai", "app"]  # "app" means Flux AI wrote it itself
    notice: str | None = None
