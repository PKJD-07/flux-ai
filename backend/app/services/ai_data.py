"""The figures the AI may talk about, worked out and formatted by the app.

Totals only: no names, email, accounts, descriptions or notes. Category and goal
names are the only words the user typed that are included.
"""
import calendar
import re
from dataclasses import dataclass
from datetime import date, timedelta
from decimal import Decimal, ROUND_HALF_UP

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app import dates
from app.models.category import Category
from app.models.transaction import Transaction
from app.services.aggregation import ZERO, get_monthly_totals
from app.services.budgets import compute_budget_progress
from app.services.pages import expenses_page
from app.services.recurring import add_months
from app.services.wealth import goal_list

HISTORY_MONTHS = 6
UPCOMING_DAYS = 30
NAME_LIMIT = 60
BUDGET_WORDS = {"over": "over the limit", "warning": "close to the limit", "on_track": "within the limit"}


def rupees(amount) -> str:
    """Indian grouping, as the app shows it: 1234567 is 12,34,567 and 0.5 is 0.50"""
    sign = "-" if amount < 0 else ""
    whole, paise = f"{abs(amount):.2f}".split(".")
    paise = "" if paise == "00" else f".{paise}"  # whole rupees are shown without them
    return f"{sign}\u20b9{group_indian(whole)}{paise}"


def group_indian(digits: str) -> str:
    if len(digits) <= 3:
        return digits
    return re.sub(r"\B(?=(\d\d)+$)", ",", digits[:-3]) + "," + digits[-3:]


def percent(value: Decimal) -> str:
    return f"{value.quantize(Decimal('0.1'), rounding=ROUND_HALF_UP)}%"


def month_name(month: int, year: int) -> str:
    return f"{calendar.month_name[month]} {year}"


def day_name(day) -> str:
    return f"{day.day} {calendar.month_name[day.month]} {day.year}"


@dataclass
class Figures:
    """The same facts twice: as numbers for the rules, and as text for the AI."""

    month: int
    year: int
    is_current: bool  # the chosen month is the one we are in
    months: list  # oldest first, the chosen month last
    categories: list  # from the Expenses page: this month and last
    budgets: list
    goals: list
    upcoming: list  # {category, amount, date}

    @property
    def has_data(self) -> bool:
        return bool(
            any(m["income"] or m["expenses"] for m in self.months)
            or self.budgets or self.goals or self.upcoming
        )

    @property
    def average_expenses(self) -> Decimal:
        # A month still running would pull the average down, so it counts only if it is all there is
        months = self.months[:-1] if self.is_current else self.months
        spent = [m["expenses"] for m in months if m["expenses"]] or [m["expenses"] for m in self.months if m["expenses"]]
        return (sum(spent, ZERO) / len(spent)).quantize(Decimal("0.01")) if spent else ZERO

    def as_text(self) -> dict:
        """What is sent to the AI. Every amount is already formatted."""
        last = add_months(date(self.year, self.month, 1), -1)
        total = sum((c["total"] for c in self.categories), ZERO)
        last_total = sum((c["previous"] for c in self.categories), ZERO)

        months = []
        for m in self.months:
            rate = percent(m["net"] * 100 / m["income"]) if m["income"] > 0 else "no income"
            months.append({
                "month": month_name(m["month"], m["year"]),
                "income": rupees(m["income"]), "expenses": rupees(m["expenses"]),
                "savings": rupees(m["net"]), "savings_rate": rate,
            })

        categories = []
        for c in self.categories:
            row = {
                "category": c["category_name"][:NAME_LIMIT],
                "this_month": rupees(c["total"]),
                "last_month": rupees(c["previous"]),
            }
            if c["percent"] is not None and c["total"]:
                row["share_of_this_month"] = percent(c["percent"])
            if c["change"]:
                row["change"] = f"{'up' if c['change'] > 0 else 'down'} {rupees(abs(c['change']))}"
                if c["change_percent"] is not None:
                    row["change_percent"] = percent(abs(c["change_percent"]))
            categories.append(row)

        budgets = []
        for b in self.budgets:
            over = b["remaining"] < 0
            budgets.append({
                "category": b["category_name"][:NAME_LIMIT],
                "limit": rupees(b["monthly_limit"]),
                "spent": rupees(b["spent"]),
                "over_by" if over else "left": rupees(abs(b["remaining"])),
                "used": percent(b["percent_used"]),
                "status": BUDGET_WORDS[b["status"]],
            })

        goals = []
        for g in self.goals:
            row = {
                "goal": g["name"][:NAME_LIMIT],
                "target": rupees(g["target_amount"]), "saved": rupees(g["saved"]),
                "remaining": rupees(g["remaining"]), "progress": percent(g["percent"]),
                "target_date": day_name(date.fromisoformat(g["target_date"])),
                "planned_per_month": rupees(g["monthly_contribution"]),
                "status": g["status"].replace("_", " "),
            }
            if g["monthly_needed"] is not None:
                row["needed_per_month"] = rupees(g["monthly_needed"])
            goals.append(row)

        note = "This month is not finished yet." if self.is_current else None
        return {
            "selected_month": month_name(self.month, self.year),
            "month_before": month_name(last.month, last.year),
            "today": day_name(dates.today_ist()),
            **({"note": note} if note else {}),
            "months": months,
            "average_monthly_expenses": rupees(self.average_expenses),
            "spending_this_month_total": rupees(total),
            "spending_last_month_total": rupees(last_total),
            "spending_by_category": categories,
            "budgets_this_month": budgets,
            "goals_today": goals,
            "recurring_payments_due_in_next_30_days": [
                {"category": u["category"][:NAME_LIMIT], "amount": rupees(u["amount"]), "due": day_name(u["date"])}
                for u in self.upcoming
            ],
            "recurring_due_total": rupees(sum((u["amount"] for u in self.upcoming), ZERO)),
        }


async def upcoming_payments(db: AsyncSession, user_id: str) -> list[dict]:
    """Repeating expenses dated after today, up to 30 days ahead. No descriptions."""
    today = dates.today_ist()
    rows = await db.execute(
        select(Category.name, Transaction.amount, Transaction.date)
        .join(Category, Category.id == Transaction.category_id)
        .where(
            Transaction.user_id == user_id,
            Category.user_id == user_id,
            Transaction.type == "expense",
            Transaction.is_recurring.is_(True),
            Transaction.date > today,
            Transaction.date <= today + timedelta(days=UPCOMING_DAYS),
            Transaction.deleted_at.is_(None),
        )
        .order_by(Transaction.date, Transaction.amount.desc(), Category.name)
    )
    return [{"category": name, "amount": amount, "date": day} for name, amount, day in rows.all()]


async def collect_figures(db: AsyncSession, user_id: str, month: int, year: int) -> Figures:
    today = dates.today_ist()
    return Figures(
        month=month,
        year=year,
        is_current=(month, year) == (today.month, today.year),
        months=await get_monthly_totals(db, user_id, month, year, HISTORY_MONTHS),
        categories=(await expenses_page(db, user_id, month, year))["categories"],
        budgets=await compute_budget_progress(db, user_id, month, year),
        goals=await goal_list(db, user_id),
        upcoming=await upcoming_payments(db, user_id),
    )
