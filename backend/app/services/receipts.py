import os
import uuid
from datetime import datetime
from typing import Optional
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from fastapi import HTTPException

from app.config import get_settings
from app.models.receipt import Receipt
from app.models.transaction import Transaction


# File upload constraints
MAX_FILE_SIZE = 5 * 1024 * 1024  # 5MB
ALLOWED_MIME_TYPES = {
    "image/jpeg",
    "image/png",
    "image/gif",
    "image/webp",
    "application/pdf",
}


async def save_receipt(
    db: AsyncSession,
    user_id: str,
    transaction_id: str,
    file,
    filename: str,
) -> Receipt:
    settings = get_settings()

    # Verify transaction exists and belongs to user
    tx = (
        await db.execute(
            select(Transaction).where(
                Transaction.id == transaction_id,
                Transaction.user_id == user_id,
            )
        )
    ).scalar_one_or_none()

    if not tx:
        raise ValueError("Transaction not found")

    # Read file content first for validation
    content = await file.read()

    # Validate file size
    if len(content) > MAX_FILE_SIZE:
        raise HTTPException(
            status_code=413,
            detail=f"File too large. Maximum size is {MAX_FILE_SIZE // (1024 * 1024)}MB",
        )

    # Validate MIME type
    mime_type = file.content_type or "application/octet-stream"
    if mime_type not in ALLOWED_MIME_TYPES:
        raise HTTPException(
            status_code=415,
            detail=f"Unsupported file type. Allowed: {', '.join(sorted(ALLOWED_MIME_TYPES))}",
        )

    # Ensure receipts directory exists
    os.makedirs(settings.receipts_dir, exist_ok=True)

    # Generate unique filename
    ext = os.path.splitext(filename)[1]
    unique_filename = f"{uuid.uuid4().hex}{ext}"
    file_path = os.path.join(settings.receipts_dir, unique_filename)

    # Save file
    with open(file_path, "wb") as f:
        f.write(content)

    # Create receipt record with sanitized mime_type
    receipt = Receipt(
        user_id=user_id,
        transaction_id=transaction_id,
        file_path=unique_filename,  # Store relative path
        original_filename=filename,
        mime_type=mime_type,
        file_size=len(content),
    )
    db.add(receipt)
    await db.flush()
    return receipt


async def get_receipt(
    db: AsyncSession,
    receipt_id: str,
    user_id: str,
) -> Optional[Receipt]:
    receipt = (
        await db.execute(
            select(Receipt).where(
                Receipt.id == receipt_id,
                Receipt.user_id == user_id,
            )
        )
    ).scalar_one_or_none()
    return receipt


async def get_receipts_for_transaction(
    db: AsyncSession,
    transaction_id: str,
    user_id: str,
) -> list[Receipt]:
    receipts = (
        await db.execute(
            select(Receipt).where(
                Receipt.transaction_id == transaction_id,
                Receipt.user_id == user_id,
            ).order_by(Receipt.created_at.desc())
        )
    ).scalars().all()
    return list(receipts)


def remove_receipt_file(stored_name: str) -> None:
    try:
        os.remove(os.path.join(get_settings().receipts_dir, stored_name))
    except FileNotFoundError:
        pass


async def delete_receipt(
    db: AsyncSession,
    receipt_id: str,
    user_id: str,
) -> bool:
    receipt = (
        await db.execute(
            select(Receipt).where(
                Receipt.id == receipt_id,
                Receipt.user_id == user_id,
            )
        )
    ).scalar_one_or_none()

    if not receipt:
        return False

    remove_receipt_file(receipt.file_path)

    # Delete record
    await db.delete(receipt)
    await db.flush()
    return True