import decimal
from datetime import datetime, date

DateType = date
import sqlalchemy as sa
from sqlalchemy import String, DECIMAL, Boolean, Date, ForeignKey, CheckConstraint, Text, TIMESTAMP, Index, UniqueConstraint, func
from sqlalchemy.orm import Mapped, mapped_column, relationship
from sqlalchemy.dialects.postgresql import UUID
from app.database import Base, new_id


class Transaction(Base):
    __tablename__ = "transactions"
    id: Mapped[str] = mapped_column(UUID(as_uuid=False), primary_key=True, default=new_id)
    user_id: Mapped[str] = mapped_column(UUID(as_uuid=False), ForeignKey("users.id"), nullable=False)
    amount: Mapped[decimal.Decimal] = mapped_column(DECIMAL(19, 4), nullable=False)
    type: Mapped[str] = mapped_column(String(10), nullable=False)
    category_id: Mapped[str] = mapped_column(UUID(as_uuid=False), ForeignKey("categories.id"), nullable=False)
    account_id: Mapped[str | None] = mapped_column(UUID(as_uuid=False), ForeignKey("accounts.id", ondelete="SET NULL"))
    description: Mapped[str | None] = mapped_column(String(500))
    date: Mapped[date] = mapped_column(Date, nullable=False)
    payment_method: Mapped[str | None] = mapped_column(String(50))
    notes: Mapped[str | None] = mapped_column(Text)
    # The migration set no database default, so the model has to supply one
    is_recurring: Mapped[bool] = mapped_column(Boolean, default=False, server_default=sa.false())
    recurring_frequency: Mapped[str | None] = mapped_column(String(20))
    recurring_parent_id: Mapped[str | None] = mapped_column(UUID(as_uuid=False), ForeignKey("transactions.id"))
    # The date the series scheduled this row for. Set only on generated rows,
    # and unchanged when the row is moved to another day.
    occurrence_date: Mapped[DateType | None] = mapped_column(Date)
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
        UniqueConstraint("recurring_parent_id", "occurrence_date", name="uq_tx_parent_occurrence"),
        Index("ix_tx_user_recurring", "user_id", "is_recurring"),
    )