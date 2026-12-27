"""Bank accounts, transfers, goals and contributions

Revision ID: 0008_accounts_goals
Revises: 0007_accounts
Create Date: 2026-12-26

"""
import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects.postgresql import UUID

revision = "0008_accounts_goals"
down_revision = "0007_accounts"
branch_labels = None
depends_on = None


def _id():
    return sa.Column("id", UUID(as_uuid=False), primary_key=True)


def _user():
    return sa.Column("user_id", UUID(as_uuid=False), sa.ForeignKey("users.id"), nullable=False)


def _money(name):
    return sa.Column(name, sa.DECIMAL(19, 4), nullable=False)


def _stamp(name):
    return sa.Column(name, sa.TIMESTAMP(timezone=True), server_default=sa.func.now(), nullable=False)


def _account_link(name):
    return sa.Column(name, UUID(as_uuid=False), sa.ForeignKey("accounts.id", ondelete="SET NULL"))


def upgrade():
    op.create_table(
        "accounts",
        _id(), _user(),
        sa.Column("name", sa.String(100), nullable=False),
        sa.Column("bank", sa.String(100)),
        sa.Column("type", sa.String(10), nullable=False),
        _money("opening_balance"),
        sa.Column("opening_date", sa.Date(), nullable=False),
        sa.Column("last4", sa.String(4)),
        _stamp("created_at"), _stamp("updated_at"),
        sa.CheckConstraint("type IN ('savings','current','salary','cash','credit')", name="ck_account_type"),
        sa.CheckConstraint("last4 IS NULL OR last4 ~ '^[0-9]{4}$'", name="ck_account_last4"),
    )
    op.create_index("ix_account_user", "accounts", ["user_id"])

    for table in ("transactions", "recurring_series"):
        op.add_column(table, _account_link("account_id"))
    op.create_index("ix_tx_account", "transactions", ["account_id"])

    op.create_table(
        "transfers",
        _id(), _user(),
        _account_link("from_account_id"), _account_link("to_account_id"),
        _money("amount"),
        sa.Column("date", sa.Date(), nullable=False),
        sa.Column("note", sa.String(200)),
        _stamp("created_at"),
        sa.CheckConstraint("amount > 0", name="ck_transfer_amount"),
    )
    op.create_index("ix_transfer_user_date", "transfers", ["user_id", "date"])

    op.create_table(
        "goals",
        _id(), _user(),
        sa.Column("name", sa.String(100), nullable=False),
        sa.Column("icon", sa.String(16), nullable=False),
        _money("target_amount"),
        sa.Column("target_date", sa.Date(), nullable=False),
        _money("monthly_contribution"),
        _stamp("created_at"), _stamp("updated_at"),
        sa.CheckConstraint("target_amount > 0", name="ck_goal_target"),
        sa.CheckConstraint("monthly_contribution >= 0", name="ck_goal_monthly"),
    )
    op.create_index("ix_goal_user", "goals", ["user_id"])

    op.create_table(
        "goal_contributions",
        _id(), _user(),
        sa.Column("goal_id", UUID(as_uuid=False), sa.ForeignKey("goals.id", ondelete="CASCADE"), nullable=False),
        _money("amount"),
        sa.Column("date", sa.Date(), nullable=False),
        sa.Column("note", sa.String(200)),
        _stamp("created_at"),
        sa.CheckConstraint("amount <> 0", name="ck_contribution_amount"),
    )
    op.create_index("ix_contribution_goal", "goal_contributions", ["goal_id", "date"])


def downgrade():
    op.drop_table("goal_contributions")
    op.drop_table("goals")
    op.drop_table("transfers")
    op.drop_index("ix_tx_account", "transactions")
    op.drop_column("recurring_series", "account_id")
    op.drop_column("transactions", "account_id")
    op.drop_table("accounts")
