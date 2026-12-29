import csv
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
from app.services.csv_import import preview_csv, parse_csv_rows, import_csv, find_duplicates
from app.services.transactions import TransactionFilters
from app.models.category import Category


router = APIRouter(prefix="/import-export", tags=["import-export"])

MAX_CSV_BYTES = 2 * 1024 * 1024


async def _read_csv(file: UploadFile) -> str:
    data = await file.read(MAX_CSV_BYTES + 1)
    if len(data) > MAX_CSV_BYTES:
        raise HTTPException(status_code=413, detail="File too large. Maximum size is 2 MB")
    try:
        # Excel adds a BOM. Postgres cannot store NUL characters
        return data.decode("utf-8-sig").replace("\0", "")
    except UnicodeDecodeError:
        raise HTTPException(status_code=400, detail="File must be valid UTF-8")


@router.get("/export/csv")
async def export_csv(
    date_from: str = None,
    date_to: str = None,
    category_id: UUIDStr | None = None,
    type: str = None,
    user_id: str = Depends(get_current_user_id),
    db: AsyncSession = Depends(get_db, scope="function"),
):
    try:
        filters = TransactionFilters(
            date_from=date_from and date.fromisoformat(date_from),
            date_to=date_to and date.fromisoformat(date_to),
            category_id=category_id,
            type=type,
        )
    except ValueError:
        raise HTTPException(status_code=400, detail="Invalid date. Use YYYY-MM-DD")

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
    db: AsyncSession = Depends(get_db, scope="function"),
):
    contents = await _read_csv(file)
    try:
        preview = await preview_csv(contents)
    except csv.Error:
        raise HTTPException(status_code=400, detail="Could not read the CSV file")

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


async def _parse_upload(file: UploadFile, mapping: str) -> tuple[dict, list[dict]]:
    """The parsed file, and the rows of it that can be imported."""
    # Parse mapping JSON
    try:
        mapping_dict = json.loads(mapping)
    except json.JSONDecodeError:
        raise HTTPException(status_code=400, detail="Invalid mapping JSON")
    if not isinstance(mapping_dict, dict):
        raise HTTPException(status_code=400, detail="Invalid mapping JSON")

    contents = await _read_csv(file)
    try:
        parsed = await parse_csv_rows(contents, mapping_dict)
    except csv.Error:
        raise HTTPException(status_code=400, detail="Could not read the CSV file")

    # Rows with errors hold placeholder values (today's date, zero), so skip them
    bad_rows = {e["row"] for e in parsed["errors"]}
    good_rows = [row for row in parsed["rows"] if row["row"] not in bad_rows]
    return parsed, good_rows


@router.post("/import/csv/check")
async def import_check(
    file: UploadFile = File(...),
    mapping: str = Form(...),
    user_id: str = Depends(get_current_user_id),
    db: AsyncSession = Depends(get_db, scope="function"),
):
    """Count the rows already recorded, before anything is saved."""
    _, good_rows = await _parse_upload(file, mapping)
    return {"duplicates": len(await find_duplicates(db, user_id, good_rows))}


@router.post("/import/csv/confirm")
async def import_confirm(
    file: UploadFile = File(...),
    mapping: str = Form(...),
    include_duplicates: bool = Form(False),
    user_id: str = Depends(get_current_user_id),
    db: AsyncSession = Depends(get_db, scope="function"),
):
    parsed, good_rows = await _parse_upload(file, mapping)

    left_out = set() if include_duplicates else await find_duplicates(db, user_id, good_rows)
    inserted = await import_csv(db, user_id, [row for row in good_rows if row["row"] not in left_out])

    return {
        "inserted": inserted,
        "duplicates": len(left_out),
        "total_parsed": len(parsed["rows"]),
        "errors": parsed["errors"],
    }