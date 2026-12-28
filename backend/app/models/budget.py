import decimal
from datetime import datetime
from sqlalchemy import String, DECIMAL, ForeignKey, CheckConstraint, SmallInteger, TIMESTAMP, func, UniqueConstraint, Index
from sqlalchemy.orm import Mapped, mapped_column
from sqlalchemy.dialects.postgresql import UUID
from app.database import Base, new_id


class Budget(Base):
    __tablename__ = "budgets"
    id: Mapped[str] = mapped_column(UUID(as_uuid=False), primary_key=True, default=new_id)
    user_id: Mapped[str] = mapped_column(UUID(as_uuid=False), ForeignKey("users.id"), nullable=False)
    category_id: Mapped[str] = mapped_column(UUID(as_uuid=False), ForeignKey("categories.id"), nullable=False)
    monthly_limit: Mapped[decimal.Decimal] = mapped_column(DECIMAL(19, 4), nullable=False)
    month: Mapped[int] = mapped_column(SmallInteger, nullable=False)
    year: Mapped[int] = mapped_column(SmallInteger, nullable=False)
    deleted_at: Mapped[datetime | None] = mapped_column(TIMESTAMP(timezone=True))
    created_at: Mapped[datetime] = mapped_column(TIMESTAMP(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(TIMESTAMP(timezone=True), server_default=func.now(), onupdate=func.now())

    __table_args__ = (
        CheckConstraint("monthly_limit >= 0", name="ck_budget_monthly_limit_nonneg"),
        CheckConstraint("month BETWEEN 1 AND 12", name="ck_budget_month_range"),
        CheckConstraint("year BETWEEN 2000 AND 2100", name="ck_budget_year_range"),
        UniqueConstraint("user_id", "category_id", "month", "year", name="uq_budget_user_cat_month_year"),
        Index("ix_budget_user_month_year", "user_id", "month", "year"),
    )