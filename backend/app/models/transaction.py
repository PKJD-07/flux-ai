import decimal
from datetime import datetime, date
import sqlalchemy as sa
from sqlalchemy import String, DECIMAL, Boolean, Date, ForeignKey, CheckConstraint, Text, TIMESTAMP, Index, func
from sqlalchemy.orm import Mapped, mapped_column, relationship
from sqlalchemy.dialects.postgresql import UUID
from app.database import Base


class Transaction(Base):
    __tablename__ = "transactions"
    id: Mapped[str] = mapped_column(UUID(as_uuid=True), primary_key=True)
    user_id: Mapped[str] = mapped_column(UUID(as_uuid=True), ForeignKey("users.id"), nullable=False)
    amount: Mapped[decimal.Decimal] = mapped_column(DECIMAL(19, 4), nullable=False)
    type: Mapped[str] = mapped_column(String(10), nullable=False)
    category_id: Mapped[str] = mapped_column(UUID(as_uuid=True), ForeignKey("categories.id"), nullable=False)
    description: Mapped[str | None] = mapped_column(String(500))
    date: Mapped[date] = mapped_column(Date, nullable=False)
    payment_method: Mapped[str | None] = mapped_column(String(50))
    notes: Mapped[str | None] = mapped_column(Text)
    is_recurring: Mapped[bool] = mapped_column(Boolean, server_default=sa.false())
    recurring_frequency: Mapped[str | None] = mapped_column(String(20))
    recurring_parent_id: Mapped[str | None] = mapped_column(UUID(as_uuid=True), ForeignKey("transactions.id"))
    deleted_at: Mapped[datetime | None] = mapped_column(TIMESTAMP(timezone=True))
    created_at: Mapped[datetime] = mapped_column(TIMESTAMP(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(TIMESTAMP(timezone=True), server_default=func.now(), onupdate=func.now())

    # Relationships
    category: Mapped["Category"] = relationship("Category", lazy="selectin")

    __table_args__ = (
        CheckConstraint("amount > 0", name="ck_transaction_amount_positive"),
        CheckConstraint("type IN ('income','expense')", name="ck_transaction_type"),
        Index("ix_tx_user_date", "user_id", "date"),
        Index("ix_tx_user_category", "user_id", "category_id"),
        Index("ix_tx_user_recurring", "user_id", "is_recurring"),
    )