import csv
import io
import re
from collections import Counter
from datetime import date, datetime
from decimal import Decimal, InvalidOperation
from typing import Optional
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.category import Category
from app.models.transaction import Transaction
from app.schemas.transaction import _check_year
from app.services.csv_export import undo_defuse
from app import dates

# Day always comes before month
DATE_FORMATS = ("%Y-%m-%d", "%d/%m/%Y", "%d-%m-%Y")
# Plain digits, Indian commas (1,23,456) or western commas (123,456)
AMOUNT_PATTERN = re.compile(r"-?(\d+|\d{1,2}(,\d{2})*,\d{3}|\d{1,3}(,\d{3})+)(\.\d+)?")


def parse_date(text: str) -> date:
    for fmt in DATE_FORMATS:
        try:
            return datetime.strptime(text, fmt).date()
        except ValueError:
            pass
    raise ValueError(f"'{text}' is not a date. Use DD/MM/YYYY, DD-MM-YYYY or YYYY-MM-DD")


def parse_amount(text: str) -> Decimal:
    number = text.replace("\u20b9", "").strip()  # the rupee sign
    if not AMOUNT_PATTERN.fullmatch(number):
        raise InvalidOperation(f"'{text}' is not a number")
    return Decimal(number.replace(",", ""))


async def preview_csv(contents: str) -> dict:
    reader = csv.DictReader(io.StringIO(contents), restval="")
    rows = list(reader)

    if not rows:
        return {"headers": [], "mapping": {}, "row_count": 0, "errors": ["Empty CSV"], "sample_rows": []}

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
        elif h_lower in ("description", "desc", "memo"):
            mapping["description"] = h
        elif h_lower in ("notes", "note"):
            mapping["notes"] = h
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
        "headers": headers,
        "mapping": mapping,
        "row_count": len(rows),
        "errors": errors,
        "sample_rows": rows[:5],
    }


def _cell(row: dict, mapping: dict, field: str) -> str:
    # An unmapped field must stay empty, even if the file has a column with a blank header
    column = mapping.get(field)
    return undo_defuse(row.get(column, "").strip()) if column else ""


async def parse_csv_rows(contents: str, mapping: dict) -> dict:
    """
    Parse CSV rows and return both parsed data and row-level errors.
    Returns: {"rows": [...], "errors": [{"row": 1, "field": "amount", "message": "..."}]}
    """
    reader = csv.DictReader(io.StringIO(contents), restval="")  # short rows give "", not None
    parsed = []
    errors = []

    # Row numbers as a spreadsheet shows them: blank rows count, and a cell with line
    # breaks is still one row. DictReader skips blank rows, so number them separately
    numbers = [n for n, cells in enumerate(csv.reader(io.StringIO(contents)), start=1) if cells]

    for row_num, row in zip(numbers[1:], reader):  # the first one is the header
        row_errors = []
        row_data = {"row": row_num}

        # An unquoted comma, as in 1,23,456, shifts the cells: do not guess
        if None in row:
            row_errors.append({"row": row_num, "field": "row", "message": "More cells than columns. Put values containing commas in quotes"})

        # Parse date
        try:
            row_data["date"] = _check_year(parse_date(_cell(row, mapping, "date")))  # same limits as the form
        except ValueError as e:
            row_errors.append({"row": row_num, "field": "date", "message": str(e)})
            row_data["date"] = dates.today_ist()

        # Parse amount
        try:
            amount = parse_amount(_cell(row, mapping, "amount"))
            if amount <= 0:
                row_errors.append({"row": row_num, "field": "amount", "message": "Amount must be positive"})
            # The column is DECIMAL(19, 4)
            elif amount >= Decimal("1e15"):
                row_errors.append({"row": row_num, "field": "amount", "message": "Amount is too large"})
            # Rupees and paise only. Judged by value, so 45000.0000 from an old export still imports
            elif amount % Decimal("0.01"):
                row_errors.append({"row": row_num, "field": "amount", "message": "Amount has more than 2 decimal places"})
            row_data["amount"] = amount
        except InvalidOperation as e:
            row_errors.append({"row": row_num, "field": "amount", "message": f"Invalid amount: {e}"})
            row_data["amount"] = Decimal("0")

        # Parse type
        tx_type = _cell(row, mapping, "type").lower()
        if tx_type not in ("income", "expense"):
            row_errors.append({"row": row_num, "field": "type", "message": f"Invalid type '{tx_type}', must be 'income' or 'expense'"})
            tx_type = "expense"
        row_data["type"] = tx_type

        # Optional fields
        row_data["category_name"] = _cell(row, mapping, "category")
        for field in ("description", "payment_method", "notes"):
            row_data[field] = _cell(row, mapping, field) or None
        for field, limit in (("description", 500), ("payment_method", 50)):
            if len(row_data[field] or "") > limit:
                row_errors.append({"row": row_num, "field": field, "message": f"Longer than {limit} characters"})

        parsed.append(row_data)
        errors.extend(row_errors)

    return {"rows": parsed, "errors": errors}


def _same_entry(day: date, amount: Decimal, kind: str, description: Optional[str]) -> tuple:
    return (day, amount, kind, (description or "").strip())


async def find_duplicates(db: AsyncSession, user_id: str, rows: list[dict]) -> set[int]:
    """Numbers of the rows that match a transaction the user already has.

    Each saved transaction matches one row, so only as many rows as are saved count.
    """
    if not rows:
        return set()
    days = [row["date"] for row in rows]
    saved = await db.execute(
        select(Transaction.date, Transaction.amount, Transaction.type, Transaction.description)
        .where(
            Transaction.user_id == user_id,
            Transaction.deleted_at.is_(None),
            # A range, because one value per date could pass the database's parameter limit
            Transaction.date.between(min(days), max(days)),
        )
    )
    unmatched = Counter(_same_entry(*entry) for entry in saved.all())
    duplicates = set()
    for row in rows:
        key = _same_entry(row["date"], row["amount"], row["type"], row["description"])
        if unmatched[key]:
            unmatched[key] -= 1
            duplicates.add(row["row"])
    return duplicates


# Where a row goes when its category name matches nothing
FALLBACK_NAMES = {"expense": "other", "income": "other income"}


async def import_csv(db: AsyncSession, user_id: str, parsed_rows: list[dict]) -> int:
    inserted = 0
    # Loaded once, not once per row. Top-level comes first, so it wins a shared name
    categories = (await db.execute(
        select(Category)
        .where(Category.user_id == user_id, Category.deleted_at.is_(None))
        .order_by(Category.parent_category_id.nulls_first(), Category.id)
    )).scalars().all()
    # A name only matches a category of the row's own type
    ids_by_name = {}
    first_of_kind = {}
    for cat in categories:
        ids_by_name.setdefault((cat.kind, cat.name.lower()), cat.id)
        first_of_kind.setdefault(cat.kind, cat.id)

    for row in parsed_rows:
        kind = row["type"]
        category_id = (
            ids_by_name.get((kind, row["category_name"].lower()))
            or ids_by_name.get((kind, FALLBACK_NAMES[kind]))
            or first_of_kind.get(kind)  # the fallback category was renamed
        )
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
            notes=row["notes"],
        )
        db.add(tx)
        inserted += 1

    await db.flush()
    return inserted