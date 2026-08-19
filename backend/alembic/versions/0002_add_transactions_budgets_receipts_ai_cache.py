"""add transactions budgets receipts ai_insight_cache

Revision ID: 0002_add_transactions_budgets_receipts_ai_cache
Revises: 0001_seed
Create Date: 2026-08-18

"""
import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects.postgresql import UUID

revision = "0002_add_tx_budgets_receipts_ai"
down_revision = "0001_seed"
branch_labels = None
depends_on = None


def upgrade():
    # transactions table
    op.create_table(
        "transactions",
        sa.Column("id", UUID(as_uuid=True), primary_key=True),
        sa.Column("user_id", UUID(as_uuid=True), sa.ForeignKey("users.id"), nullable=False),
        sa.Column("amount", sa.DECIMAL(19, 4), nullable=False),
        sa.Column("type", sa.String(10), nullable=False),
        sa.Column("category_id", UUID(as_uuid=True), sa.ForeignKey("categories.id"), nullable=False),
        sa.Column("description", sa.String(500)),
        sa.Column("date", sa.Date(), nullable=False),
        sa.Column("payment_method", sa.String(50)),
        sa.Column("notes", sa.Text()),
        sa.Column("is_recurring", sa.Boolean(), default=False),
        sa.Column("recurring_frequency", sa.String(20)),
        sa.Column("recurring_parent_id", UUID(as_uuid=True), sa.ForeignKey("transactions.id")),
        sa.Column("deleted_at", sa.TIMESTAMP(timezone=True)),
        sa.Column("created_at", sa.TIMESTAMP(timezone=True), server_default=sa.func.now()),
        sa.Column("updated_at", sa.TIMESTAMP(timezone=True), server_default=sa.func.now()),
        sa.CheckConstraint("amount > 0", name="ck_transaction_amount_positive"),
        sa.CheckConstraint("type IN ('income','expense')", name="ck_transaction_type"),
    )
    op.create_index("ix_tx_user_date", "transactions", ["user_id", "date"])
    op.create_index("ix_tx_user_category", "transactions", ["user_id", "category_id"])
    op.create_index("ix_tx_user_recurring", "transactions", ["user_id", "is_recurring"])

    # budgets table
    op.create_table(
        "budgets",
        sa.Column("id", UUID(as_uuid=True), primary_key=True),
        sa.Column("user_id", UUID(as_uuid=True), sa.ForeignKey("users.id"), nullable=False),
        sa.Column("category_id", UUID(as_uuid=True), sa.ForeignKey("categories.id"), nullable=False),
        sa.Column("monthly_limit", sa.DECIMAL(19, 4), nullable=False),
        sa.Column("month", sa.SmallInteger(), nullable=False),
        sa.Column("year", sa.SmallInteger(), nullable=False),
        sa.Column("deleted_at", sa.TIMESTAMP(timezone=True)),
        sa.Column("created_at", sa.TIMESTAMP(timezone=True), server_default=sa.func.now()),
        sa.Column("updated_at", sa.TIMESTAMP(timezone=True), server_default=sa.func.now()),
        sa.CheckConstraint("monthly_limit >= 0", name="ck_budget_monthly_limit_nonneg"),
        sa.CheckConstraint("month BETWEEN 1 AND 12", name="ck_budget_month_range"),
        sa.CheckConstraint("year BETWEEN 2000 AND 2100", name="ck_budget_year_range"),
        sa.UniqueConstraint("user_id", "category_id", "month", "year", name="uq_budget_user_cat_month_year"),
    )
    op.create_index("ix_budget_user_month_year", "budgets", ["user_id", "month", "year"])

    # receipts table
    op.create_table(
        "receipts",
        sa.Column("id", UUID(as_uuid=True), primary_key=True),
        sa.Column("user_id", UUID(as_uuid=True), sa.ForeignKey("users.id"), nullable=False),
        sa.Column("transaction_id", UUID(as_uuid=True), sa.ForeignKey("transactions.id"), nullable=False),
        sa.Column("file_path", sa.String(500), nullable=False),
        sa.Column("original_filename", sa.String(255)),
        sa.Column("mime_type", sa.String(100)),
        sa.Column("file_size", sa.BigInteger()),
        sa.Column("created_at", sa.TIMESTAMP(timezone=True), server_default=sa.func.now()),
    )

    # ai_insight_cache table
    op.create_table(
        "ai_insight_cache",
        sa.Column("id", UUID(as_uuid=True), primary_key=True),
        sa.Column("user_id", UUID(as_uuid=True), sa.ForeignKey("users.id"), nullable=False),
        sa.Column("query_type", sa.String(50), nullable=False),
        sa.Column("query_hash", sa.String(64), nullable=False),
        sa.Column("response_text", sa.Text(), nullable=False),
        sa.Column("data_snapshot", sa.JSON(), nullable=False),
        sa.Column("expires_at", sa.TIMESTAMP(timezone=True), nullable=False),
        sa.Column("created_at", sa.TIMESTAMP(timezone=True), server_default=sa.func.now()),
        sa.UniqueConstraint("user_id", "query_type", "query_hash", name="uq_ai_cache_user_type_hash"),
    )
    op.create_index("ix_ai_cache_expires", "ai_insight_cache", ["expires_at"])


def downgrade():
    op.drop_index("ix_ai_cache_expires", table_name="ai_insight_cache")
    op.drop_table("ai_insight_cache")
    op.drop_table("receipts")
    op.drop_index("ix_budget_user_month_year", table_name="budgets")
    op.drop_table("budgets")
    op.drop_index("ix_tx_user_recurring", table_name="transactions")
    op.drop_index("ix_tx_user_category", table_name="transactions")
    op.drop_index("ix_tx_user_date", table_name="transactions")
    op.drop_table("transactions")