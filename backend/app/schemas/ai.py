from __future__ import annotations

from pydantic import BaseModel


class AIAskRequest(BaseModel):
    question: str
    context_month: int
    context_year: int


class AIAskResponse(BaseModel):
    answer: str