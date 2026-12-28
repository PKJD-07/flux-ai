import decimal
from datetime import datetime, date
from sqlalchemy import String, DECIMAL, Boolean, Date, ForeignKey, Text, TIMESTAMP, Index, func
from sqlalchemy.orm import Mapped, mapped_column
from sqlalchemy.dialects.postgresql import UUID, ARRAY
from app.database import Base


class RecurringSeries(Base):
    """What a series repeats. Kept apart from the first transaction, which is history."""

    __tablename__ = "recurring_series"
    template_id: Mapped[str] = mapped_column(
        UUID(as_uuid=False), ForeignKey("transactions.id", ondelete="CASCADE"), primary_key=True
    )
    user_id: Mapped[str] = mapped_column(UUID(as_uuid=False), ForeignKey("users.id"), nullable=False)
    frequency: Mapped[str] = mapped_column(String(20), nullable=False)
    start_date: Mapped[date] = mapped_column(Date, nullable=False)
    amount: Mapped[decimal.Decimal] = mapped_column(DECIMAL(19, 4), nullable=False)
    type: Mapped[str] = mapped_column(String(10), nullable=False)
    category_id: Mapped[str] = mapped_column(UUID(as_uuid=False), ForeignKey("categories.id"), nullable=False)
    account_id: Mapped[str | None] = mapped_column(UUID(as_uuid=False), ForeignKey("accounts.id", ondelete="SET NULL"))
    description: Mapped[str | None] = mapped_column(String(500))
    payment_method: Mapped[str | None] = mapped_column(String(50))
    notes: Mapped[str | None] = mapped_column(Text)
    paused: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False, server_default="false")
    # Occurrences up to this date already exist (or were removed on purpose)
    generated_until: Mapped[date | None] = mapped_column(Date)
    # Occurrences the user deleted permanently: never create these again
    skipped_dates: Mapped[list] = mapped_column(ARRAY(Date), nullable=False, default=list, server_default="{}")
    created_at: Mapped[datetime] = mapped_column(TIMESTAMP(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(TIMESTAMP(timezone=True), server_default=func.now(), onupdate=func.now())

    __table_args__ = (Index("ix_series_user", "user_id"),)
