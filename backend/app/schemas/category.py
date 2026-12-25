# This file uses Python 3.11+ syntax for union types (X | Y)
# Requires Python 3.11 or from __future__ import annotations

from datetime import datetime
from pydantic import BaseModel, ConfigDict
from typing import Optional

from app.schemas.common import UUIDStr


class CategoryCreate(BaseModel):
    name: str
    parent_category_id: Optional[UUIDStr] = None


class CategoryUpdate(BaseModel):
    name: Optional[str] = None
    parent_category_id: Optional[UUIDStr] = None


class CategoryOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: str
    user_id: str
    name: str
    parent_category_id: Optional[str]
    is_default: bool
    is_custom: bool
    deleted_at: Optional[datetime]
    created_at: datetime
    updated_at: datetime