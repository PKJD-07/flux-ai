"""add updated_at to receipts and ai_insight_cache

Revision ID: 0003_add_updated_at
Revises: 0002_add_tx_budgets_receipts_ai
Create Date: 2026-12-25

"""
import sqlalchemy as sa
from alembic import op

revision = "0003_add_updated_at"
down_revision = "0002_add_tx_budgets_receipts_ai"
branch_labels = None
depends_on = None


def upgrade():
    for table in ("receipts", "ai_insight_cache"):
        op.add_column(
            table,
            sa.Column("updated_at", sa.TIMESTAMP(timezone=True), server_default=sa.func.now()),
        )


def downgrade():
    for table in ("receipts", "ai_insight_cache"):
        op.drop_column(table, "updated_at")
