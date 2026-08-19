import csv
import io
from datetime import date
from decimal import Decimal, InvalidOperation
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


async def parse_csv_rows(contents: str, mapping: dict) -> dict:
    """
    Parse CSV rows and return both parsed data and row-level errors.
    Returns: {"rows": [...], "errors": [{"row": 1, "field": "amount", "message": "..."}]}
    """
    reader = csv.DictReader(io.StringIO(contents))
    parsed = []
    errors = []

    for i, row in enumerate(reader):
        row_num = i + 1  # 1-based for user display
        row_errors = []
        row_data = {}

        # Parse date
        try:
            row_data["date"] = date.fromisoformat(row[mapping["date"]].strip())
        except (ValueError, KeyError) as e:
            row_errors.append({"row": row_num, "field": "date", "message": f"Invalid date format: {e}"})
            row_data["date"] = date.today()

        # Parse amount
        try:
            amount_str = row[mapping["amount"]].strip()
            amount = Decimal(amount_str)
            if amount <= 0:
                row_errors.append({"row": row_num, "field": "amount", "message": "Amount must be positive"})
            row_data["amount"] = amount
        except (InvalidOperation, KeyError) as e:
            row_errors.append({"row": row_num, "field": "amount", "message": f"Invalid amount: {e}"})
            row_data["amount"] = Decimal("0")

        # Parse type
        tx_type = row.get(mapping.get("type", ""), "").strip().lower()
        if tx_type not in ("income", "expense"):
            row_errors.append({"row": row_num, "field": "type", "message": f"Invalid type '{tx_type}', must be 'income' or 'expense'"})
            tx_type = "expense"
        row_data["type"] = tx_type

        # Optional fields
        row_data["category_name"] = row.get(mapping.get("category", ""), "").strip()
        row_data["description"] = row.get(mapping.get("description", ""), "").strip() or None
        row_data["payment_method"] = row.get(mapping.get("payment_method", ""), "").strip() or None

        parsed.append(row_data)
        errors.extend(row_errors)

    return {"rows": parsed, "errors": errors}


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