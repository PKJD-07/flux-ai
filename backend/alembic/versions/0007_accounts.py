"""Google accounts, category kinds, AI usage counts

Revision ID: 0007_accounts
Revises: 0006_skipped_dates
Create Date: 2026-12-25

"""
import sqlalchemy as sa
from alembic import op

revision = "0007_accounts"
down_revision = "0006_skipped_dates"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column("users", sa.Column("google_sub", sa.String(255)))
    op.create_unique_constraint("uq_users_google_sub", "users", ["google_sub"])
    op.add_column("users", sa.Column("session_version", sa.Integer(), nullable=False, server_default="0"))
    op.add_column("users", sa.Column("age_confirmed_at", sa.TIMESTAMP(timezone=True)))
    # Users are told apart by google_sub. Google can give an old address to a new account
    op.drop_constraint("users_email_key", "users", type_="unique")

    op.add_column("categories", sa.Column("kind", sa.String(10), nullable=False, server_default="expense"))
    op.create_check_constraint("ck_category_kind", "categories", "kind IN ('income','expense')")

    # scope is a user id, or "app" for the whole app
    op.create_table(
        "ai_usage",
        sa.Column("scope", sa.String(36), primary_key=True),
        sa.Column("day", sa.Date(), primary_key=True),
        sa.Column("count", sa.Integer(), nullable=False),
    )


def downgrade():
    op.drop_table("ai_usage")
    op.drop_constraint("ck_category_kind", "categories", type_="check")
    op.drop_column("categories", "kind")
    op.create_unique_constraint("users_email_key", "users", ["email"])
    op.drop_column("users", "age_confirmed_at")
    op.drop_column("users", "session_version")
    op.drop_constraint("uq_users_google_sub", "users", type_="unique")
    op.drop_column("users", "google_sub")
