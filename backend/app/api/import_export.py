import io
import json
from datetime import date
from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile
from fastapi.responses import StreamingResponse
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select

from app.api.deps import get_current_user_id, get_db
from app.schemas.common import UUIDStr
from app.services.csv_export import export_transactions_csv
from app.services.csv_import import preview_csv, parse_csv_rows, import_csv
from app.services.transactions import TransactionFilters
from app.models.category import Category


router = APIRouter(prefix="/import-export", tags=["import-export"])


@router.get("/export/csv")
async def export_csv(
    date_from: str = None,
    date_to: str = None,
    category_id: UUIDStr | None = None,
    type: str = None,
    user_id: str = Depends(get_current_user_id),
    db: AsyncSession = Depends(get_db),
):
    try:
        filters = TransactionFilters(
            date_from=date_from and date.fromisoformat(date_from),
            date_to=date_to and date.fromisoformat(date_to),
            category_id=category_id,
            type=type,
        )
    except ValueError as e:
        raise HTTPException(status_code=400, detail=f"Invalid date format: {str(e)}")

    csv_text = await export_transactions_csv(db, user_id, filters)

    return StreamingResponse(
        io.StringIO(csv_text),
        media_type="text/csv",
        headers={"Content-Disposition": "attachment; filename=transactions.csv"},
    )


@router.post("/import/csv/preview")
async def import_preview(
    file: UploadFile = File(...),
    user_id: str = Depends(get_current_user_id),
    db: AsyncSession = Depends(get_db),
):
    try:
        contents = (await file.read()).decode("utf-8")
    except UnicodeDecodeError:
        raise HTTPException(status_code=400, detail="File must be valid UTF-8")

    preview = await preview_csv(contents)

    # Add available categories for mapping UI
    categories = (
        await db.execute(
            select(Category).where(
                Category.user_id == user_id, Category.deleted_at.is_(None)
            )
        )
    ).scalars().all()

    preview["available_categories"] = [
        {"id": c.id, "name": c.name} for c in categories
    ]

    return preview


@router.post("/import/csv/confirm")
async def import_confirm(
    file: UploadFile = File(...),
    mapping: str = Form(...),
    user_id: str = Depends(get_current_user_id),
    db: AsyncSession = Depends(get_db),
):
    # Parse mapping JSON
    try:
        mapping_dict = json.loads(mapping)
    except json.JSONDecodeError:
        raise HTTPException(status_code=400, detail="Invalid mapping JSON")

    # Read and decode file
    try:
        contents = (await file.read()).decode("utf-8")
    except UnicodeDecodeError:
        raise HTTPException(status_code=400, detail="File must be valid UTF-8")

    parsed = await parse_csv_rows(contents, mapping_dict)

    # Rows with errors hold placeholder values (today's date, zero), so skip them
    bad_rows = {e["row"] for e in parsed["errors"]}
    good_rows = [row for n, row in enumerate(parsed["rows"], start=1) if n not in bad_rows]

    # Find default category "Other"
    default_cat = (
        await db.execute(
            select(Category).where(
                Category.user_id == user_id,
                Category.name == "Other",
                Category.deleted_at.is_(None),
            )
        )
    ).scalar_one_or_none()

    if not default_cat:
        raise HTTPException(status_code=400, detail="Default category 'Other' not found")

    inserted = await import_csv(db, user_id, good_rows, default_cat.id)

    return {"inserted": inserted, "total_parsed": len(parsed["rows"])}