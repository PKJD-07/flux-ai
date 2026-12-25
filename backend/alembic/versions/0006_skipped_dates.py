"""remember permanently deleted occurrences

Revision ID: 0006_skipped_dates
Revises: 0005_category_names
Create Date: 2026-12-25

"""
import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects.postgresql import ARRAY

revision = "0006_skipped_dates"
down_revision = "0005_category_names"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column(
        "recurring_series",
        sa.Column("skipped_dates", ARRAY(sa.Date()), nullable=False, server_default="{}"),
    )


def downgrade():
    op.drop_column("recurring_series", "skipped_dates")
