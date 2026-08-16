import csv
import io
from datetime import date
from decimal import Decimal
from typing import Optional
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.category import Category
from app.models.transaction import Transaction


async def preview_csv(contents: str) -> dict:
    reader = csv.DictReader(io.StringIO(contents))
    rows = list(reader)

    if not rows:
        return {"mapping": {}, "row_count": 0, "errors": ["Empty CSV"]}

    headers = reader.fieldnames or []
    mapping = {}

    # Auto-detect column mapping
    for h in headers:
        h_lower = h.lower().strip()
        if h_lower in ("date", "transaction_date", "txn_date"):
            mapping["date"] = h
        elif h_lower in ("amount", "amt", "value"):
            mapping["amount"] = h
        elif h_lower in ("type", "txn_type", "transaction_type", "income_expense"):
            mapping["type"] = h
        elif h_lower in ("category", "cat", "category_name"):
            mapping["category"] = h
        elif h_lower in ("description", "desc", "memo", "notes", "note"):
            mapping["description"] = h
        elif h_lower in ("payment_method", "payment", "method", "pm"):
            mapping["payment_method"] = h

    errors = []
    if "date" not in mapping:
        errors.append("Missing required column: date")
    if "amount" not in mapping:
        errors.append("Missing required column: amount")
    if "type" not in mapping:
        errors.append("Missing required column: type")

    return {
        "mapping": mapping,
        "row_count": len(rows),
        "errors": errors,
        "sample_rows": rows[:5],
    }


async def parse_csv_rows(contents: str, mapping: dict) -> list[dict]:
    reader = csv.DictReader(io.StringIO(contents))
    parsed = []

    for i, row in enumerate(reader):
        try:
            tx_date = date.fromisoformat(row[mapping["date"]].strip())
        except (ValueError, KeyError):
            tx_date = date.today()

        try:
            amount = Decimal(row[mapping["amount"]].strip())
        except (ValueError, KeyError, Exception):
            amount = Decimal("0")

        tx_type = row.get(mapping.get("type", ""), "").strip().lower()
        if tx_type not in ("income", "expense"):
            tx_type = "expense"

        category_name = row.get(mapping.get("category", ""), "").strip()
        description = row.get(mapping.get("description", ""), "").strip() or None
        payment_method = row.get(mapping.get("payment_method", ""), "").strip() or None

        parsed.append({
            "date": tx_date,
            "amount": amount,
            "type": tx_type,
            "category_name": category_name,
            "description": description,
            "payment_method": payment_method,
        })

    return parsed


async def import_csv(
    db: AsyncSession,
    user_id: str,
    parsed_rows: list[dict],
    default_category_id: Optional[str] = None,
) -> int:
    inserted = 0

    for row in parsed_rows:
        category_id = default_category_id
        if row["category_name"]:
            cat = (
                await db.execute(
                    select(Category).where(
                        Category.user_id == user_id,
                        Category.name == row["category_name"],
                        Category.deleted_at.is_(None),
                    )
                )
            ).scalar_one_or_none()
            if cat:
                category_id = cat.id

        if not category_id:
            # Use "Other" as fallback
            cat = (
                await db.execute(
                    select(Category).where(
                        Category.user_id == user_id,
                        Category.name == "Other",
                        Category.deleted_at.is_(None),
                    )
                )
            ).scalar_one_or_none()
            if cat:
                category_id = cat.id

        if not category_id:
            continue

        tx = Transaction(
            user_id=user_id,
            amount=row["amount"],
            type=row["type"],
            category_id=category_id,
            description=row["description"],
            date=row["date"],
            payment_method=row["payment_method"],
        )
        db.add(tx)
        inserted += 1

    await db.flush()
    return inserted