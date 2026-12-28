"""Accounts, transfers between them, goals and the money set aside for goals."""
import decimal
from datetime import date, datetime

from sqlalchemy import CheckConstraint, Date, DECIMAL, ForeignKey, Index, String, TIMESTAMP, func
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.database import Base, new_id

DateType = date


class Account(Base):
    __tablename__ = "accounts"
    id: Mapped[str] = mapped_column(UUID(as_uuid=False), primary_key=True, default=new_id)
    user_id: Mapped[str] = mapped_column(UUID(as_uuid=False), ForeignKey("users.id"), nullable=False)
    name: Mapped[str] = mapped_column(String(100), nullable=False)
    bank: Mapped[str | None] = mapped_column(String(100))
    type: Mapped[str] = mapped_column(String(10), nullable=False)
    # Negative for money owed, as on a credit card
    opening_balance: Mapped[decimal.Decimal] = mapped_column(DECIMAL(19, 4), nullable=False)
    opening_date: Mapped[DateType] = mapped_column(Date, nullable=False)
    # Never the full account number
    last4: Mapped[str | None] = mapped_column(String(4))
    created_at: Mapped[datetime] = mapped_column(TIMESTAMP(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(TIMESTAMP(timezone=True), server_default=func.now(), onupdate=func.now())

    __table_args__ = (
        CheckConstraint("type IN ('savings','current','salary','cash','credit')", name="ck_account_type"),
        CheckConstraint("last4 IS NULL OR last4 ~ '^[0-9]{4}$'", name="ck_account_last4"),
        Index("ix_account_user", "user_id"),
    )


class Transfer(Base):
    """Money moved between two of a user's accounts. Not income and not spending."""

    __tablename__ = "transfers"
    id: Mapped[str] = mapped_column(UUID(as_uuid=False), primary_key=True, default=new_id)
    user_id: Mapped[str] = mapped_column(UUID(as_uuid=False), ForeignKey("users.id"), nullable=False)
    # A side is empty once its account is deleted, and the other balance stays as it was
    from_account_id: Mapped[str | None] = mapped_column(UUID(as_uuid=False), ForeignKey("accounts.id", ondelete="SET NULL"))
    to_account_id: Mapped[str | None] = mapped_column(UUID(as_uuid=False), ForeignKey("accounts.id", ondelete="SET NULL"))
    amount: Mapped[decimal.Decimal] = mapped_column(DECIMAL(19, 4), nullable=False)
    date: Mapped[DateType] = mapped_column(Date, nullable=False)
    note: Mapped[str | None] = mapped_column(String(200))
    created_at: Mapped[datetime] = mapped_column(TIMESTAMP(timezone=True), server_default=func.now())

    __table_args__ = (
        CheckConstraint("amount > 0", name="ck_transfer_amount"),
        Index("ix_transfer_user_date", "user_id", "date"),
    )


class Goal(Base):
    __tablename__ = "goals"
    id: Mapped[str] = mapped_column(UUID(as_uuid=False), primary_key=True, default=new_id)
    user_id: Mapped[str] = mapped_column(UUID(as_uuid=False), ForeignKey("users.id"), nullable=False)
    name: Mapped[str] = mapped_column(String(100), nullable=False)
    icon: Mapped[str] = mapped_column(String(16), nullable=False)
    target_amount: Mapped[decimal.Decimal] = mapped_column(DECIMAL(19, 4), nullable=False)
    target_date: Mapped[DateType] = mapped_column(Date, nullable=False)
    monthly_contribution: Mapped[decimal.Decimal] = mapped_column(DECIMAL(19, 4), nullable=False)
    created_at: Mapped[datetime] = mapped_column(TIMESTAMP(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(TIMESTAMP(timezone=True), server_default=func.now(), onupdate=func.now())

    __table_args__ = (
        CheckConstraint("target_amount > 0", name="ck_goal_target"),
        CheckConstraint("monthly_contribution >= 0", name="ck_goal_monthly"),
        Index("ix_goal_user", "user_id"),
    )


class GoalContribution(Base):
    """One dated amount set aside (positive) or taken back (negative)."""

    __tablename__ = "goal_contributions"
    id: Mapped[str] = mapped_column(UUID(as_uuid=False), primary_key=True, default=new_id)
    user_id: Mapped[str] = mapped_column(UUID(as_uuid=False), ForeignKey("users.id"), nullable=False)
    goal_id: Mapped[str] = mapped_column(UUID(as_uuid=False), ForeignKey("goals.id", ondelete="CASCADE"), nullable=False)
    amount: Mapped[decimal.Decimal] = mapped_column(DECIMAL(19, 4), nullable=False)
    date: Mapped[DateType] = mapped_column(Date, nullable=False)
    note: Mapped[str | None] = mapped_column(String(200))
    created_at: Mapped[datetime] = mapped_column(TIMESTAMP(timezone=True), server_default=func.now())

    __table_args__ = (
        CheckConstraint("amount <> 0", name="ck_contribution_amount"),
        Index("ix_contribution_goal", "goal_id", "date"),
    )
