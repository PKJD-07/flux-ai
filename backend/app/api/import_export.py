import io
import json
from datetime import date
from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile
from fastapi.responses import StreamingResponse
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select

from app.api.deps import get_current_user_id, get_db
from app.services.csv_export import export_transactions_csv
from app.services.csv_import import preview_csv, parse_csv_rows, import_csv
from app.services.transactions import TransactionFilters
from app.models.category import Category


router = APIRouter(prefix="/import-export", tags=["import-export"])


@router.get("/export/csv")
async def export_csv(
    date_from: str = None,
    date_to: str = None,
    category_id: str = None,
    type: str = None,
    user_id: str = Depends(get_current_user_id),
    db: AsyncSession = Depends(get_db),
):
    filters = TransactionFilters(
        date_from=date_from and date.fromisoformat(date_from),
        date_to=date_to and date.fromisoformat(date_to),
        category_id=category_id,
        type=type,
    )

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
    contents = (await file.read()).decode("utf-8")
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
    import json
    mapping_dict = json.loads(mapping)

    contents = (await file.read()).decode("utf-8")
    parsed_rows = await parse_csv_rows(contents, mapping_dict)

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

    inserted = await import_csv(db, user_id, parsed_rows, default_cat.id if default_cat else None)

    return {"inserted": inserted, "total_parsed": len(parsed_rows)}