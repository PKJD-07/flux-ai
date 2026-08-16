from pydantic import BaseModel, ConfigDict


class CategoryCreate(BaseModel):
    name: str
    parent_category_id: str | None = None


class CategoryUpdate(BaseModel):
    name: str | None = None
    parent_category_id: str | None = None


class CategoryOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: str
    user_id: str
    name: str
    parent_category_id: str | None
    is_default: bool
    is_custom: bool
    deleted_at: str | None
    created_at: str
    updated_at: str