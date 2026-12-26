from datetime import datetime
from sqlalchemy import String, TIMESTAMP, ForeignKey, Boolean, func, Index, text
from sqlalchemy.orm import Mapped, mapped_column
from sqlalchemy.dialects.postgresql import UUID
from app.database import Base, new_id


class Category(Base):
    __tablename__ = "categories"
    id: Mapped[str] = mapped_column(UUID(as_uuid=False), primary_key=True, default=new_id)
    user_id: Mapped[str] = mapped_column(UUID(as_uuid=False), ForeignKey("users.id"), nullable=False)
    name: Mapped[str] = mapped_column(String(100), nullable=False)
    kind: Mapped[str] = mapped_column(String(10), nullable=False, default="expense", server_default="expense")
    parent_category_id: Mapped[str | None] = mapped_column(UUID(as_uuid=False), ForeignKey("categories.id"))
    is_default: Mapped[bool] = mapped_column(Boolean, server_default="false")
    is_custom: Mapped[bool] = mapped_column(Boolean, server_default="false")
    deleted_at: Mapped[datetime | None] = mapped_column(TIMESTAMP(timezone=True))
    created_at: Mapped[datetime] = mapped_column(TIMESTAMP(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(TIMESTAMP(timezone=True), server_default=func.now(), onupdate=func.now())

    __table_args__ = (
        Index(
            "uq_category_active_name",
            "user_id",
            text("coalesce(parent_category_id, '00000000-0000-0000-0000-000000000000')"),
            text("lower(name)"),
            unique=True,
            postgresql_where=text("deleted_at IS NULL"),
        ),
    )