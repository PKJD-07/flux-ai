"""Recurring series.

The series row says what repeats. Each generated transaction remembers the date it
was scheduled for (occurrence_date), so it is never created twice.
"Upcoming" means dated after today in India.
"""
import calendar
from datetime import date, datetime, timedelta, timezone

from sqlalchemy import select, or_
from sqlalchemy.ext.asyncio import AsyncSession

from app import dates
from app.models.receipt import Receipt
from app.models.recurring_series import RecurringSeries
from app.models.transaction import Transaction
from app.services.receipts import remove_receipt_file

STEP_MONTHS = {"monthly": 1, "quarterly": 3, "yearly": 12}
MONTHS_AHEAD = 12
# Copied from the series to every row it creates
SERIES_FIELDS = ("amount", "type", "category_id", "account_id", "description", "payment_method", "notes")


def not_upcoming():
    """Hides generated rows until their date arrives. Use it on every list and total."""
    return or_(Transaction.occurrence_date.is_(None), Transaction.date <= dates.today_ist())


def add_months(d: date, n: int) -> date:
    month = d.month - 1 + n
    year = d.year + month // 12
    month = month % 12 + 1
    day = min(d.day, calendar.monthrange(year, month)[1])
    return date(year, month, day)


def nth_date(start: date, frequency: str, n: int) -> date:
    # Always counted from the start date, so the 31st stays the 31st where it exists
    if frequency == "weekly":
        return start + timedelta(weeks=n)
    return add_months(start, STEP_MONTHS[frequency] * n)


async def find_series(db: AsyncSession, user_id: str, tx: Transaction) -> RecurringSeries | None:
    return (
        await db.execute(
            select(RecurringSeries)
            .where(
                RecurringSeries.template_id == (tx.recurring_parent_id or tx.id),
                RecurringSeries.user_id == user_id,
            )
            .with_for_update()  # the job and the app-load top-up must take turns
        )
    ).scalar_one_or_none()


async def generate(db: AsyncSession, series: RecurringSeries) -> int:
    """Create the missing rows up to 12 months ahead. Safe to run any number of times."""
    if series.paused:
        return 0
    today = dates.today_ist()
    horizon = add_months(today, MONTHS_AHEAD)
    # A new or resumed series starts from today, so earlier dates are not filled in
    done_until = series.generated_until or today - timedelta(days=1)
    if done_until >= horizon:
        return 0

    existing = set(
        (
            await db.execute(
                select(Transaction.occurrence_date).where(
                    Transaction.recurring_parent_id == series.template_id,
                    Transaction.user_id == series.user_id,
                )
            )
        ).scalars()
    )
    existing.update(series.skipped_dates)

    created, n = 0, 1
    while (day := nth_date(series.start_date, series.frequency, n)) <= horizon:
        if day > done_until and day not in existing:
            db.add(Transaction(
                user_id=series.user_id,
                date=day,
                occurrence_date=day,
                is_recurring=True,
                recurring_frequency=series.frequency,
                recurring_parent_id=series.template_id,
                **{name: getattr(series, name) for name in SERIES_FIELDS},
            ))
            created += 1
        n += 1
    series.generated_until = horizon
    await db.flush()
    return created


async def start_series(db: AsyncSession, template: Transaction) -> RecurringSeries:
    series = RecurringSeries(
        template_id=template.id,
        user_id=template.user_id,
        frequency=template.recurring_frequency,
        start_date=template.date,
        paused=False,
        **{name: getattr(template, name) for name in SERIES_FIELDS},
    )
    db.add(series)
    await db.flush()
    await generate(db, series)
    return series


async def top_up_user(db: AsyncSession, user_id: str) -> int:
    all_series = (
        await db.execute(
            select(RecurringSeries).where(RecurringSeries.user_id == user_id).with_for_update()
        )
    ).scalars().all()
    created = 0
    for series in all_series:
        created += await generate(db, series)
    return created


async def upcoming_rows(
    db: AsyncSession, series: RecurringSeries, include_trashed: bool = False
) -> list[Transaction]:
    """Generated rows that are still to come."""
    stmt = select(Transaction).where(
        Transaction.user_id == series.user_id,
        Transaction.recurring_parent_id == series.template_id,
        Transaction.date > dates.today_ist(),
    )
    if not include_trashed:
        stmt = stmt.where(Transaction.deleted_at.is_(None))
    return list((await db.execute(stmt)).scalars())


async def delete_upcoming(
    db: AsyncSession, series: RecurringSeries, include_trashed: bool = False
) -> list[str]:
    """Delete upcoming rows. Returns receipt files to remove after the commit."""
    rows = await upcoming_rows(db, series, include_trashed)
    receipts = (
        await db.execute(
            select(Receipt).where(
                Receipt.user_id == series.user_id,
                Receipt.transaction_id.in_([r.id for r in rows]),
            )
        )
    ).scalars().all()
    for receipt in receipts:
        await db.delete(receipt)
    await db.flush()
    for row in rows:
        await db.delete(row)
    await db.flush()
    return [r.file_path for r in receipts]


async def commit_and_remove_files(db: AsyncSession, files: list[str]):
    # Commit before touching the files: a failed delete must not leave broken receipts
    await db.commit()
    for name in files:
        remove_receipt_file(name)


async def pause(db: AsyncSession, series: RecurringSeries):
    series.paused = True
    series.generated_until = None
    await commit_and_remove_files(db, await delete_upcoming(db, series))


async def pause_for_categories(db: AsyncSession, user_id: str, category_ids: list[str]):
    """A deleted category must not keep receiving new payments."""
    all_series = (
        await db.execute(
            select(RecurringSeries)
            .where(
                RecurringSeries.user_id == user_id,
                RecurringSeries.category_id.in_(category_ids),
            )
            .with_for_update()
        )
    ).scalars().all()
    files = []
    for series in all_series:
        series.paused = True
        series.generated_until = None
        files += await delete_upcoming(db, series)
    await commit_and_remove_files(db, files)


async def resume(db: AsyncSession, series: RecurringSeries):
    if series.paused:
        series.paused = False
        series.generated_until = None  # start from today, whatever happened while paused
        await generate(db, series)


async def stop(db: AsyncSession, series: RecurringSeries, trash_future_first: bool = False):
    """End a series for good: past rows stay, upcoming ones go."""
    # Trashed ones too, or restoring one later would bring the series back to life
    files = await delete_upcoming(db, series, include_trashed=True)
    template = await db.get(Transaction, series.template_id)
    # The frequency stays, to show this row once started a series
    template.is_recurring = False
    # When deleting, a first transaction that has not happened yet goes too
    if trash_future_first and template.date > dates.today_ist() and template.deleted_at is None:
        template.deleted_at = datetime.now(timezone.utc)
    await db.delete(series)
    await commit_and_remove_files(db, files)


async def update_series(db: AsyncSession, series: RecurringSeries, changes: dict):
    """Apply an edit to the series and its upcoming rows. Past rows never change."""
    values = {name: changes[name] for name in SERIES_FIELDS if name in changes}
    for name, value in values.items():
        setattr(series, name, value)

    rows = await upcoming_rows(db, series)
    template = await db.get(Transaction, series.template_id)
    if template.date > dates.today_ist() and template.deleted_at is None:
        rows.append(template)
    for row in rows:
        for name, value in values.items():
            setattr(row, name, value)
    await db.flush()

    frequency = changes.get("recurring_frequency")
    if frequency and frequency != series.frequency:
        files = await delete_upcoming(db, series)
        series.frequency = frequency
        series.generated_until = dates.today_ist()
        await generate(db, series)
        await commit_and_remove_files(db, files)
