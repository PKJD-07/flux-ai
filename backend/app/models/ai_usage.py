from datetime import date
from sqlalchemy import String, Date, Integer
from sqlalchemy.orm import Mapped, mapped_column
from app.database import Base


class AIUsage(Base):
    """How many AI calls were made on one day. scope is a user id, or "app"."""

    __tablename__ = "ai_usage"
    scope: Mapped[str] = mapped_column(String(36), primary_key=True)
    day: Mapped[date] = mapped_column(Date, primary_key=True)
    count: Mapped[int] = mapped_column(Integer, nullable=False)
