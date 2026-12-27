"""Lessons marked as done

Revision ID: 0009_lesson_done
Revises: 0008_accounts_goals
Create Date: 2026-12-26

"""
import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects.postgresql import UUID

revision = "0009_lesson_done"
down_revision = "0008_accounts_goals"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "lessons_done",
        sa.Column("user_id", UUID(as_uuid=False), sa.ForeignKey("users.id"), primary_key=True),
        sa.Column("slug", sa.String(60), primary_key=True),
        sa.Column("done_at", sa.TIMESTAMP(timezone=True), server_default=sa.func.now(), nullable=False),
    )


def downgrade():
    op.drop_table("lessons_done")
