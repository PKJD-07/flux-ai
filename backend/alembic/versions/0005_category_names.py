"""category names unique among active categories, ignoring case

Revision ID: 0005_category_names
Revises: 0004_recurring_series
Create Date: 2026-12-25

"""
from alembic import op

revision = "0005_category_names"
down_revision = "0004_recurring_series"
branch_labels = None
depends_on = None


def upgrade():
    # The old constraint also counted deleted categories, and was case sensitive
    op.drop_constraint("categories_user_id_name_parent_category_id_key", "categories", type_="unique")
    op.execute("""
        UPDATE categories SET name = left(categories.name, 90) || ' (' || left(categories.id::text, 8) || ')'
        FROM (
            SELECT id, row_number() OVER (
                PARTITION BY user_id, parent_category_id, lower(name)
                ORDER BY is_default DESC, created_at, id
            ) AS n
            FROM categories WHERE deleted_at IS NULL
        ) d
        WHERE categories.id = d.id AND d.n > 1
    """)
    op.execute("""
        CREATE UNIQUE INDEX uq_category_active_name ON categories
        (user_id, coalesce(parent_category_id, '00000000-0000-0000-0000-000000000000'), lower(name))
        WHERE deleted_at IS NULL
    """)


def downgrade():
    op.execute("DROP INDEX uq_category_active_name")
    op.create_unique_constraint(
        "categories_user_id_name_parent_category_id_key", "categories", ["user_id", "name", "parent_category_id"]
    )
