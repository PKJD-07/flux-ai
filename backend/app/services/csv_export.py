import csv
import io
from datetime import date
from decimal import Decimal
from typing import Optional
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.transaction import Transaction
from app.models.category import Category
from app.services.transactions import TransactionFilters, list_transactions


async def export_transactions_csv(
    db: AsyncSession,
    user_id: str,
    filters: TransactionFilters,
) -> str:
    result = await list_transactions(db, user_id, filters)

    output = io.StringIO()
    writer = csv.writer(output)

    writer.writerow([
        "date", "amount", "type", "category", "description",
        "payment_method", "notes", "is_recurring", "recurring_frequency"
    ])

    for tx in result["rows"]:
        cat = await db.get(Category, tx.category_id)
        writer.writerow([
            tx.date.isoformat(),
            str(tx.amount),
            tx.type,
            cat.name if cat else "",
            tx.description or "",
            tx.payment_method or "",
            tx.notes or "",
            str(tx.is_recurring).lower(),
            tx.recurring_frequency or "",
        ])

    return output.getvalue()