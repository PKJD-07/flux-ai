import os
from fastapi import APIRouter, Depends, File, HTTPException, UploadFile
from fastapi.responses import FileResponse
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_current_user_id, get_db
from app.services.receipts import (
    save_receipt,
    get_receipt,
    get_receipts_for_transaction,
    delete_receipt,
)
from app.config import get_settings
from app.schemas.common import UUIDStr


router = APIRouter(prefix="/receipts", tags=["receipts"])


@router.post("", status_code=201)
async def upload_receipt(
    transaction_id: UUIDStr = File(..., description="Transaction ID"),
    file: UploadFile = File(...),
    user_id: str = Depends(get_current_user_id),
    db: AsyncSession = Depends(get_db, scope="function"),
):
    try:
        receipt = await save_receipt(db, user_id, transaction_id, file, file.filename)
        return {
            "id": receipt.id,
            "transaction_id": receipt.transaction_id,
            "original_filename": receipt.original_filename,
            "mime_type": receipt.mime_type,
            "file_size": receipt.file_size,
            "created_at": receipt.created_at.isoformat(),
        }
    except ValueError as e:
        raise HTTPException(status_code=404, detail=str(e))


@router.get("/{receipt_id}")
async def serve_receipt(
    receipt_id: UUIDStr,
    user_id: str = Depends(get_current_user_id),
    db: AsyncSession = Depends(get_db, scope="function"),
):
    receipt = await get_receipt(db, receipt_id, user_id)
    if not receipt:
        raise HTTPException(status_code=404, detail="Receipt not found")

    settings = get_settings()
    file_path = os.path.join(settings.receipts_dir, receipt.file_path)

    if not os.path.exists(file_path):
        raise HTTPException(status_code=404, detail="Receipt file not found")

    return FileResponse(
        file_path,
        media_type=receipt.mime_type,
        filename=receipt.original_filename,
    )


@router.get("/transaction/{transaction_id}")
async def list_receipts_for_transaction(
    transaction_id: UUIDStr,
    user_id: str = Depends(get_current_user_id),
    db: AsyncSession = Depends(get_db, scope="function"),
):
    receipts = await get_receipts_for_transaction(db, transaction_id, user_id)
    return [
        {
            "id": r.id,
            "original_filename": r.original_filename,
            "mime_type": r.mime_type,
            "file_size": r.file_size,
            "created_at": r.created_at.isoformat(),
        }
        for r in receipts
    ]


@router.delete("/{receipt_id}", status_code=204)
async def delete_receipt_endpoint(
    receipt_id: UUIDStr,
    user_id: str = Depends(get_current_user_id),
    db: AsyncSession = Depends(get_db, scope="function"),
):
    success = await delete_receipt(db, receipt_id, user_id)
    if not success:
        raise HTTPException(status_code=404, detail="Receipt not found")