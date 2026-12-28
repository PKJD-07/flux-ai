"""recurring series table, occurrence dates, daily top-up marker

Revision ID: 0004_recurring_series
Revises: 0003_add_updated_at
Create Date: 2026-12-25

"""
import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects.postgresql import UUID

revision = "0004_recurring_series"
down_revision = "0003_add_updated_at"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "recurring_series",
        sa.Column("template_id", UUID(as_uuid=True), sa.ForeignKey("transactions.id", ondelete="CASCADE"), primary_key=True),
        sa.Column("user_id", UUID(as_uuid=True), sa.ForeignKey("users.id"), nullable=False),
        sa.Column("frequency", sa.String(20), nullable=False),
        sa.Column("start_date", sa.Date(), nullable=False),
        sa.Column("amount", sa.DECIMAL(19, 4), nullable=False),
        sa.Column("type", sa.String(10), nullable=False),
        sa.Column("category_id", UUID(as_uuid=True), sa.ForeignKey("categories.id"), nullable=False),
        sa.Column("description", sa.String(500)),
        sa.Column("payment_method", sa.String(50)),
        sa.Column("notes", sa.Text()),
        sa.Column("paused", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("generated_until", sa.Date()),
        sa.Column("created_at", sa.TIMESTAMP(timezone=True), server_default=sa.func.now()),
        sa.Column("updated_at", sa.TIMESTAMP(timezone=True), server_default=sa.func.now()),
    )
    op.create_index("ix_series_user", "recurring_series", ["user_id"])

    op.add_column("transactions", sa.Column("occurrence_date", sa.Date()))
    # Only one row per date gets an occurrence date, so the constraint below holds
    op.execute("""
        UPDATE transactions SET occurrence_date = date WHERE id IN (
            SELECT DISTINCT ON (recurring_parent_id, date) id FROM transactions
            WHERE recurring_parent_id IS NOT NULL
            ORDER BY recurring_parent_id, date, (deleted_at IS NOT NULL), created_at, id
        )
    """)
    op.create_unique_constraint(
        "uq_tx_parent_occurrence", "transactions", ["recurring_parent_id", "occurrence_date"]
    )
    op.execute("""
        INSERT INTO recurring_series (template_id, user_id, frequency, start_date, amount, type,
            category_id, description, payment_method, notes, generated_until)
        SELECT t.id, t.user_id, t.recurring_frequency, t.date, t.amount, t.type,
            t.category_id, t.description, t.payment_method, t.notes,
            (SELECT max(c.date) FROM transactions c WHERE c.recurring_parent_id = t.id)
        FROM transactions t
        WHERE t.recurring_parent_id IS NULL AND t.deleted_at IS NULL AND t.is_recurring IS TRUE
            AND t.recurring_frequency IN ('weekly', 'monthly', 'quarterly', 'yearly')
    """)

    # Upcoming rows with no live series behind them were never wanted: the old job
    # repeated unticked transactions and deleted series. They go to the trash.
    op.execute("""
        UPDATE transactions SET deleted_at = now()
        WHERE recurring_parent_id IS NOT NULL AND deleted_at IS NULL
            AND date > (now() AT TIME ZONE 'Asia/Kolkata')::date
            AND recurring_parent_id NOT IN (SELECT template_id FROM recurring_series)
    """)
    # The old form stored "monthly" even when Recurring was unticked
    op.execute("""
        UPDATE transactions SET recurring_frequency = NULL
        WHERE recurring_parent_id IS NULL AND is_recurring IS NOT TRUE
    """)

    op.add_column("users", sa.Column("recurring_topped_up_on", sa.Date()))


def downgrade():
    op.drop_column("users", "recurring_topped_up_on")
    op.drop_constraint("uq_tx_parent_occurrence", "transactions", type_="unique")
    op.drop_column("transactions", "occurrence_date")
    op.drop_index("ix_series_user", table_name="recurring_series")
    op.drop_table("recurring_series")
