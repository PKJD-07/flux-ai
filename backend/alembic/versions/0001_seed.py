from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects.postgresql import UUID

DEFAULT_USER_ID = "00000000-0000-0000-0000-000000000001"
DEFAULT_CATEGORIES = [
    "Food", "Transport", "Shopping", "Entertainment", "Bills",
    "Education", "Health", "Travel", "Subscriptions", "Personal", "Other",
]

revision = "0001_seed"
down_revision = None
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "users",
        sa.Column("id", UUID(as_uuid=True), primary_key=True),
        sa.Column("email", sa.String(255), unique=True, nullable=False),
        sa.Column("name", sa.String(100), nullable=False),
        sa.Column("created_at", sa.TIMESTAMP(timezone=True), server_default=sa.func.now()),
        sa.Column("updated_at", sa.TIMESTAMP(timezone=True), server_default=sa.func.now()),
    )
    # NOTE: id set EXPLICITLY to the constant - cast to UUID using CAST
    op.execute(
        sa.text(
            "INSERT INTO users (id, email, name) "
            "VALUES (CAST(:uid AS UUID), 'user@local', 'User')"
        ).bindparams(uid=DEFAULT_USER_ID)
    )
    op.create_table(
        "categories",
        sa.Column("id", UUID(as_uuid=True), primary_key=True),
        sa.Column("user_id", UUID(as_uuid=True), sa.ForeignKey("users.id"), nullable=False),
        sa.Column("name", sa.String(100), nullable=False),
        sa.Column("parent_category_id", UUID(as_uuid=True), sa.ForeignKey("categories.id")),
        sa.Column("is_default", sa.Boolean(), server_default=sa.false()),
        sa.Column("is_custom", sa.Boolean(), server_default=sa.false()),
        sa.Column("deleted_at", sa.TIMESTAMP(timezone=True)),
        sa.Column("created_at", sa.TIMESTAMP(timezone=True), server_default=sa.func.now()),
        sa.Column("updated_at", sa.TIMESTAMP(timezone=True), server_default=sa.func.now()),
        sa.UniqueConstraint("user_id", "name", "parent_category_id"),
    )
    for name in DEFAULT_CATEGORIES:
        op.execute(
            sa.text(
                "INSERT INTO categories (id, user_id, name, is_default, is_custom) "
                "VALUES (gen_random_uuid(), CAST(:uid AS UUID), :name, TRUE, FALSE)"
            ).bindparams(uid=DEFAULT_USER_ID, name=name)
        )


def downgrade():
    op.execute(sa.text("DELETE FROM categories"))
    op.execute(sa.text("DELETE FROM users"))
    op.drop_table("categories")
    op.drop_table("users")