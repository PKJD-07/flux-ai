from pydantic import BaseModel, ConfigDict


class ReceiptOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: str
    user_id: str
    transaction_id: str
    file_path: str
    original_filename: str | None
    mime_type: str | None
    file_size: int | None
    created_at: str