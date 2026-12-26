"""Create a demo user with sample data. Development only:  python -m app.demo"""
import asyncio
import sys
from decimal import Decimal

from sqlalchemy import select

from app import dates
from app.config import get_settings
from app.database import SessionLocal, engine
from app.models.category import Category
from app.models.user import User
from app.services.account import delete_account
from app.services.auth import SESSION_COOKIE, create_session_token, sign_in
from app.services.budgets import upsert_budget
from app.services.recurring import add_months, commit_and_remove_files
from app.services.transactions import create_transaction

# A real Google "sub" is all digits, so this can never be a real person
DEMO_SUB = "demo"

# (category, type, amount, day of month, description)
SAMPLE = (
    ("Salary", "income", "45000", 1, "Salary"),
    ("Housing", "expense", "12000", 3, "Rent"),
    ("Food", "expense", "3200", 5, "Groceries"),
    ("Transport", "expense", "900", 8, "Metro card"),
    ("Bills", "expense", "1450", 12, "Electricity"),
    ("Entertainment", "expense", "600", 18, "Movie night"),
    ("Food", "expense", "850", 22, "Dinner out"),
)
BUDGETS = (("Food", "5000"), ("Transport", "1500"), ("Entertainment", "1000"))


async def main():
    if get_settings().is_production:
        sys.exit("Refusing to run: set APP_ENV=development. Never run this against production.")

    async with SessionLocal() as db:
        old = (await db.execute(select(User).where(User.google_sub == DEMO_SUB))).scalar_one_or_none()
        if old:  # start again from a clean demo user
            await commit_and_remove_files(db, await delete_account(db, old.id))

        claims = {"sub": DEMO_SUB, "email": "demo@example.com", "name": "Demo User"}
        user = await sign_in(db, claims, confirm_adult=True)
        rows = await db.execute(select(Category).where(Category.user_id == user.id))
        ids = {c.name: c.id for c in rows.scalars()}

        today = dates.today_ist()
        for months_ago in (2, 1, 0):
            month = add_months(today.replace(day=1), -months_ago)
            for category, kind, amount, day, description in SAMPLE:
                when = month.replace(day=day)
                if when > today:
                    continue
                await create_transaction(db, user.id, {
                    "amount": Decimal(amount), "type": kind, "category_id": ids[category],
                    "description": description, "date": when,
                })
        for category, limit in BUDGETS:
            await upsert_budget(db, user.id, ids[category], today.month, today.year, Decimal(limit))

        token = create_session_token(user)
        await db.commit()
    await engine.dispose()

    print("Demo user created. To sign in as it, open the app, paste this into the browser")
    print("console and reload:\n")
    print(f'document.cookie = "{SESSION_COOKIE}={token}; path=/"')


if __name__ == "__main__":
    asyncio.run(main())
