from datetime import datetime, date
from sqlalchemy import String, TIMESTAMP, Date, Integer, func
from sqlalchemy.orm import Mapped, mapped_column
from sqlalchemy.dialects.postgresql import UUID
from app.database import Base, new_id


class User(Base):
    __tablename__ = "users"
    id: Mapped[str] = mapped_column(UUID(as_uuid=False), primary_key=True, default=new_id)
    email: Mapped[str] = mapped_column(String(255), nullable=False)
    name: Mapped[str] = mapped_column(String(100), nullable=False)
    # Google's permanent id for the person. This, not the email, says who they are
    google_sub: Mapped[str | None] = mapped_column(String(255), unique=True)
    # Raised on sign-out, which makes every older session cookie invalid
    session_version: Mapped[int] = mapped_column(Integer, nullable=False, default=0, server_default="0")
    age_confirmed_at: Mapped[datetime | None] = mapped_column(TIMESTAMP(timezone=True))
    recurring_topped_up_on: Mapped[date | None] = mapped_column(Date)
    created_at: Mapped[datetime] = mapped_column(TIMESTAMP(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(TIMESTAMP(timezone=True), server_default=func.now(), onupdate=func.now())