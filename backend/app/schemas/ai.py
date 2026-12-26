from __future__ import annotations

from pydantic import BaseModel, Field


class AIAskRequest(BaseModel):
    # Capped, so one question cannot eat the free AI quota
    question: str = Field(min_length=1, max_length=500)
    context_month: int = Field(ge=1, le=12)
    context_year: int = Field(ge=2000, le=2100)


class AIAskResponse(BaseModel):
    answer: str
