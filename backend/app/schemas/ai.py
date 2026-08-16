from pydantic import BaseModel


class AIAskRequest(BaseModel):
    question: str
    context_month: int
    context_year: int


class AIAskResponse(BaseModel):
    answer: str


class InsightCard(BaseModel):
    type: str  # spending | budget_warning | positive
    title: str
    message: str