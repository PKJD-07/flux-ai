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
from app.models.wealth import Account, Goal
from app.services.account import delete_account
from app.services.auth import DEMO_SUB, SESSION_COOKIE, create_session_token, sign_in
from app.services.budgets import upsert_budget
from app.services.recurring import add_months, commit_and_remove_files
from app.services.transactions import create_transaction
from app.services.wealth import add_contribution

# (category, type, day of month, description, amount in each of the last 6 months, this one last)
SAMPLE = (
    ("Salary", "income", 1, "Salary", ("45000", "45000", "45000", "45000", "45000", "45000")),
    ("Freelance", "income", 15, "Website work", ("0", "0", "0", "0", "8000", "0")),
    ("Housing", "expense", 3, "Rent", ("12000", "12000", "12000", "12000", "12000", "12000")),
    ("Food", "expense", 5, "Groceries", ("3000", "3200", "2900", "3400", "3100", "4100")),
    ("Transport", "expense", 8, "Metro card", ("900", "950", "880", "1000", "920", "980")),
    ("Bills", "expense", 12, "Electricity", ("1450", "1500", "1380", "1420", "1460", "1510")),
    ("Shopping", "expense", 14, "Clothes", ("1500", "0", "2200", "1800", "1200", "1300")),
    ("Entertainment", "expense", 18, "Movie night", ("600", "500", "700", "650", "600", "1200")),
    ("Food", "expense", 22, "Dinner out", ("700", "850", "600", "900", "800", "1400")),
)
BUDGETS = (("Food", "6000"), ("Transport", "1500"), ("Entertainment", "1000"))
# (name, icon, target, months to go, planned monthly, money set aside as (months ago, amount))
GOALS = (
    ("Emergency fund", "\U0001f6df", "100000", 10, "7000", ((3, "10000"), (2, "10000"), (1, "10000"))),
    ("New laptop", "\U0001f4bb", "60000", 6, "5000", ((2, "8000"), (1, "8000"))),
)
# (name, type, balance on the day it was opened; negative means money owed)
ACCOUNTS = (("Salary account", "salary", "20000"), ("Credit card", "credit", "-4500"))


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
        this_month = today.replace(day=1)
        accounts = [
            Account(
                user_id=user.id, name=name, type=kind, opening_balance=Decimal(balance),
                opening_date=add_months(this_month, -5),
            )
            for name, kind, balance in ACCOUNTS
        ]
        db.add_all(accounts)
        await db.flush()
        for index, months_ago in enumerate((5, 4, 3, 2, 1, 0)):
            month = add_months(this_month, -months_ago)
            for category, kind, day, description, amounts in SAMPLE:
                when = month.replace(day=day)
                if when > today or amounts[index] == "0":
                    continue
                row = {
                    "amount": Decimal(amounts[index]), "type": kind, "category_id": ids[category],
                    "description": description, "date": when, "account_id": accounts[0].id,
                }
                # The latest rent repeats, so there is a payment coming up
                if description == "Rent" and add_months(when, 1) > today:
                    row.update(is_recurring=True, recurring_frequency="monthly")
                await create_transaction(db, user.id, row)
        for category, limit in BUDGETS:
            await upsert_budget(db, user.id, ids[category], today.month, today.year, Decimal(limit))

        for name, icon, target, months_to_go, monthly, saved in GOALS:
            goal = Goal(
                user_id=user.id, name=name, icon=icon, target_amount=Decimal(target),
                target_date=add_months(this_month, months_to_go), monthly_contribution=Decimal(monthly),
            )
            db.add(goal)
            await db.flush()
            for months_ago, amount in saved:
                await add_contribution(db, user.id, goal, Decimal(amount), add_months(this_month, -months_ago))

        token = create_session_token(user)
        await db.commit()
    await engine.dispose()

    print("Demo user created. To sign in as it, open the app, paste this into the browser")
    print("console and reload:\n")
    print(f'document.cookie = "{SESSION_COOKIE}={token}; path=/"')


if __name__ == "__main__":
    asyncio.run(main())
