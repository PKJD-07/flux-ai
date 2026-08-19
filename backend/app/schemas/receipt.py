# This file uses Python 3.11+ syntax for union types (X | Y)
# Requires Python 3.11 or from __future__ import annotations

from datetime import datetime
from pydantic import BaseModel, ConfigDict
from typing import Optional


class ReceiptOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: str
    user_id: str
    transaction_id: str
    file_path: str
    original_filename: Optional[str]
    mime_type: Optional[str]
    file_size: Optional[int]
    created_at: datetime