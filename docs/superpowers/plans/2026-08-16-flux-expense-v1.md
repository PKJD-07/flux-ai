# Flux Expense V1 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build Flux Expense V1 — a single-user, INR-only AI-assisted personal expense tracker (backend FastAPI/Postgres/SQLAlchemy, frontend React/TS/Vite/Tailwind), with Claude used only to phrase already-computed numbers.

**Architecture:** Backend-first. SQLAlchemy models + Alembic migrations seed one explicit-ID user and default categories. All aggregation/financial math lives in pure, fully-tested service functions (`services/aggregation.py`, `services/budget`, `services/recurring.py`); API routers are thin. Claude is a downstream consumer of computed `Decimal`s only, never a calculator. Frontend is a Vite SPA consuming a typed `api.ts` service layer.

**Tech Stack:** Python 3.12, FastAPI, SQLAlchemy 2.x, Alembic, Pydantic v2, asyncpg, Postgres 16, pytest. React 18, TypeScript, Vite, Tailwind CSS, Framer Motion, Recharts, Zustand, Axios. Anthropic SDK (`anthropic`).

**Spec:** `docs/superpowers/specs/2026-08-16-flux-expense-v1-design.md` — read it alongside this plan; every decision below argues from it.

## Global Constraints

- Money is `DECIMAL(19,4)` in Postgres, `decimal.Decimal` in Python. **Never cast to `float`.** Serialize amounts as **strings** in JSON (Pydantic v2 does this for `Decimal` by default — do not add `float` casts).
- `user_id` is non-nullable on every table. V1 resolves it via `get_current_user()` in `app/api/deps.py` returning the constant `DEFAULT_USER_ID` (`00000000-0000-0000-0000-000000000001`). Real auth later = change only that function.
- Seed migration inserts the user row with `id` set **explicitly** to `DEFAULT_USER_ID` (not a random UUID).
- Soft delete = set `deleted_at` (TIMESTAMPTZ); never hard-delete transaction/category/budget rows. Reports ignore `deleted_at` (join on id regardless); pickers filter `deleted_at IS NULL`.
- Recurring definition (single source of truth): **Template** = `recurring_parent_id IS NULL AND recurring_frequency IS NOT NULL`. **Instance** = `recurring_parent_id IS NOT NULL`. `is_recurring` boolean is a convenience index only.
- Category delete: soft-delete; cascade soft-deletes budgets referencing it; **does NOT auto-restore** budgets. Block deletion (`400`) of `is_default=true` rows. Block create of subcategories at depth ≥ 2 (parent's parent not null).
- CLI amounts from API are strings; all arithmetic is Python `Decimal`.
- Authoritative task test files: `backend/tests/test_aggregation.py`, `test_budget_calc.py`, `test_recurring.py`, `test_categories.py`, `test_ai_cache.py`, `test_csv.py`.
- Commit after every task with a conventional message (`feat:`, `test:`, `chore:`).

---

## File Structure

```
backend/
  pyproject.toml
  alembic.ini
  alembic/
    env.py
    script.py.mako
    versions/0001_seed.py
  app/
    __init__.py
    main.py
    config.py
    database.py
    models/__init__.py, user.py, category.py, transaction.py, budget.py, receipt.py, ai_cache.py
    schemas/__init__.py, category.py, transaction.py, budget.py, receipt.py, ai.py
    api/__init__.py, deps.py, categories.py, transactions.py, budgets.py, dashboard.py, receipts.py, ai.py, import_export.py
    services/__init__.py, aggregation.py, recurring.py, csv_import.py, csv_export.py, ai_client.py, categories.py
    tasks/__init__.py, recurring_generator.py
    utils/__init__.py, decimal_helpers.py
  uploads/receipts/   (created at runtime; gitignored)
  tests/conftest.py + 6 test files
frontend/
  package.json, tsconfig.json, vite.config.ts, tailwind.config.js, postcss.config.js, index.html, .env
  src/
    main.tsx, App.tsx, types/index.ts
    styles/globals.css
    services/api.ts, services/storage.ts
    store/useAppStore.ts
    hooks/useTheme.ts, useTransactions.ts, useBudgets.ts, useAI.ts
    utils/format.ts, utils/chartColors.ts
    components/ui/*, components/layout/*, components/charts/*, components/transactions/*, components/budgets/*, components/dashboard/*, components/ai/*
    pages/Dashboard.tsx, Transactions.tsx, Budgets.tsx, AskFlux.tsx, Settings.tsx
.env.example, docker-compose.yml, README.md, .gitignore (add backend/uploads/)
```

---

## Phase 0 — Project Scaffolding

### Task 0.1: Backend project + config + DB engine

**Files:**
- Create: `backend/pyproject.toml`
- Create: `backend/app/config.py`
- Create: `backend/app/database.py`
- Create: `backend/app/__init__.py`
- Create: `backend/.env` (from `.env.example`, with real `ANTHROPIC_API_KEY` placeholder)
- Create: `.env.example` (root)
- Create: `docker-compose.yml` (root)

**Interfaces:**
- Produces: `app.config.get_settings()` → Settings (pydantic-settings), `app.database.engine`, `app.database.Base` (DeclarativeBase), `app.database.get_session()` async generator, `app.database.SessionLocal`.

- [ ] **Step 1: Write `backend/pyproject.toml`**

```toml
[project]
name = "flux-expense-backend"
version = "0.1.0"
requires-python = ">=3.12"
dependencies = [
  "fastapi>=0.115",
  "uvicorn[standard]>=0.30",
  "sqlalchemy>=2.0.30",
  "alembic>=1.13",
  "asyncpg>=0.29",
  "pydantic>=2.7",
  "pydantic-settings>=2.3",
  "anthropic>=0.40",
  "python-multipart>=0.0.9",
  "apscheduler>=3.10",
]

[project.optional-dependencies]
test = ["pytest>=8.2", "pytest-asyncio>=0.23", "httpx>=0.27"]

[tool.pytest.ini_options]
asyncio_mode = "auto"
testpaths = ["tests"]
```

- [ ] **Step 2: Write `backend/app/config.py`**

```python
from functools import lru_cache
from pydantic_settings import BaseSettings, SettingsConfigDict

class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")
    database_url: str = "postgresql+asyncpg://flux:flux@localhost:5432/flux_expense"
    anthropic_api_key: str = ""
    receipts_dir: str = "./uploads/receipts"
    default_user_id: str = "00000000-0000-0000-0000-000000000001"

@lru_cache
def get_settings() -> Settings:
    return Settings()
```

- [ ] **Step 3: Write `backend/app/database.py`**

```python
from sqlalchemy.ext.asyncio import create_async_engine, async_sessionmaker, AsyncSession
from sqlalchemy.orm import DeclarativeBase
from app.config import get_settings

settings = get_settings()
engine = create_async_engine(settings.database_url, echo=False)
SessionLocal = async_sessionmaker(engine, class_=AsyncSession, expire_on_commit=False)

class Base(DeclarativeBase):
    pass

async def get_session() -> AsyncSession:
    async with SessionLocal() as session:
        yield session
```

- [ ] **Step 4: Write `.env.example` (root)** and **`docker-compose.yml`** per spec Section 7.1/7.2 (copy verbatim).
- [ ] **Step 5: Add `backend/uploads/` to `.gitignore`** (append `backend/uploads/`).
- [ ] **Step 6: Commit** `git add backend/pyproject.toml backend/app/config.py backend/app/database.py backend/app/__init__.py .env.example docker-compose.yml .gitignore && git commit -m "chore: backend scaffolding, config, db engine, docker-compose"`

### Task 0.2: FastAPI app factory + health route

**Files:**
- Create: `backend/app/main.py`

**Interfaces:**
- Consumes: `app.database.engine`
- Produces: `app.main.app` (FastAPI instance) mounted at `/api/v1`.

- [ ] **Step 1: Write `backend/app/main.py`**

```python
from contextlib import asynccontextmanager
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

@asynccontextmanager
async def lifespan(app: FastAPI):
    yield

app = FastAPI(title="Flux Expense", version="1.0.0", lifespan=lifespan)
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

@app.get("/health")
async def health():
    return {"status": "ok"}
```

- [ ] **Step 2: Smoke test** — run `uvicorn app.main:app` and `curl localhost:8000/health` → `{"status":"ok"}`.
- [ ] **Step 3: Commit** `git commit -m "feat: FastAPI app factory with health route"`

### Task 0.3: Alembic setup

**Files:**
- Create: `backend/alembic.ini`
- Create: `backend/alembic/env.py`
- Create: `backend/alembic/script.py.mako`

- [ ] **Step 1: Write `backend/alembic.ini`** (set `script_location = alembic`, `sqlalchemy.url = ` empty — env.py loads from settings).

- [ ] **Step 2: Write `backend/alembic/env.py`**

```python
from logging.config import fileConfig
from alembic import context
from sqlalchemy import pool
from sqlalchemy.engine import Connection
from app.database import engine, Base
from app import models  # noqa: F401 ensure models imported

config = context.config
if config.config_file_name:
    fileConfig(config.config_file_name)
target_metadata = Base.metadata

def run_migrations_offline():
    from app.config import get_settings
    url = get_settings().database_url
    context.configure(url=url, target_metadata=target_metadata, literal_binds=True, compare_type=True)
    with context.begin_transaction():
        context.run_migrations()

def do_run_migrations(connection: Connection):
    context.configure(connection=connection, target_metadata=target_metadata, compare_type=True)
    with context.begin_transaction():
        context.run_migrations()

async def run_migrations_online():
    async with engine.connect() as connection:
        await connection.run_sync(do_run_migrations)
    await engine.dispose()

if context.is_offline_mode():
    run_migrations_offline()
else:
    import asyncio
    asyncio.run(run_migrations_online())
```

- [ ] **Step 3: Write `backend/alembic/script.py.mako`** (standard Alembic template with `from alembic import op` and `from sqlalchemy import *`).
- [ ] **Step 4: Commit** `git commit -m "chore: alembic configuration"`

### Task 0.4: Seed migration (explicit user id + default categories)

**Files:**
- Create: `backend/alembic/versions/0001_seed.py`

**Interfaces:**
- Produces: user row id = `DEFAULT_USER_ID` constant; 11 default categories with `is_default=true`, `parent_category_id=NULL`.

> ⚠️ The migration INSERTs `users.id` with the exact constant `00000000-0000-0000-0000-000000000001` so `get_current_user()` matches. Random UUID here breaks every FK.

- [ ] **Step 1: Write the migration**

```python
from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects.postgresql import UUID

DEFAULT_USER_ID = "00000000-0000-0000-0000-000000000001"
DEFAULT_CATEGORIES = [
    "Food", "Transport", "Shopping", "Entertainment", "Bills",
    "Education", "Health", "Travel", "Subscriptions", "Personal", "Other",
]

revision = "0001_seed"
down_revision = None
branch_labels = None
depends_on = None

def upgrade():
    op.create_table(
        "users",
        sa.Column("id", UUID(as_uuid=True), primary_key=True),
        sa.Column("email", sa.String(255), unique=True, nullable=False),
        sa.Column("name", sa.String(100), nullable=False),
        sa.Column("created_at", sa.TIMESTAMP(timezone=True), server_default=sa.func.now()),
        sa.Column("updated_at", sa.TIMESTAMP(timezone=True), server_default=sa.func.now()),
    )
    # NOTE: id set EXPLICITLY to the constant
    op.execute(
        sa.text(
            "INSERT INTO users (id, email, name) "
            "VALUES (:uid, 'user@local', 'User')"
        ).bindparams(uid=DEFAULT_USER_ID)
    )
    op.create_table(
        "categories",
        sa.Column("id", UUID(as_uuid=True), primary_key=True),
        sa.Column("user_id", UUID(as_uuid=True), sa.ForeignKey("users.id"), nullable=False),
        sa.Column("name", sa.String(100), nullable=False),
        sa.Column("parent_category_id", UUID(as_uuid=True), sa.ForeignKey("categories.id")),
        sa.Column("is_default", sa.Boolean(), server_default=sa.false()),
        sa.Column("is_custom", sa.Boolean(), server_default=sa.false()),
        sa.Column("deleted_at", sa.TIMESTAMP(timezone=True)),
        sa.Column("created_at", sa.TIMESTAMP(timezone=True), server_default=sa.func.now()),
        sa.Column("updated_at", sa.TIMESTAMP(timezone=True), server_default=sa.func.now()),
        sa.UniqueConstraint("user_id", "name", "parent_category_id"),
    )
    for name in DEFAULT_CATEGORIES:
        op.execute(
            sa.text(
                "INSERT INTO categories (id, user_id, name, is_default, is_custom) "
                "VALUES (gen_random_uuid(), :uid, :name, TRUE, FALSE)"
            ).bindparams(uid=DEFAULT_USER_ID, name=name)
        )

def downgrade():
    op.execute(sa.text("DELETE FROM categories"))
    op.execute(sa.text("DELETE FROM users"))
    op.drop_table("categories")
    op.drop_table("users")
```

- [ ] **Step 2: Run `docker compose up -d` then `cd backend && uv run alembic upgrade head`.** Verify `SELECT count(*) FROM categories;` = 11 and `SELECT id FROM users;` = the constant.
- [ ] **Step 3: Commit** `git commit -m "feat: seed migration with explicit user id and default categories"`

### Task 0.5: Frontend project scaffold

**Files:**
- Create: `frontend/package.json`, `tsconfig.json`, `vite.config.ts`, `tailwind.config.js`, `postcss.config.js`, `index.html`, `src/main.tsx`, `src/App.tsx`, `src/styles/globals.css`, `frontend/.env` (VITE_API_BASE=/api/v1)

- [ ] **Step 1: Write `frontend/package.json`**

```json
{
  "name": "flux-expense-frontend",
  "private": true,
  "version": "0.1.0",
  "type": "module",
  "scripts": {
    "dev": "vite",
    "build": "tsc && vite build",
    "preview": "vite preview",
    "test": "vitest"
  },
  "dependencies": {
    "react": "^18.3.1",
    "react-dom": "^18.3.1",
    "react-router-dom": "^6.26.0",
    "axios": "^1.7.0",
    "framer-motion": "^11.3.0",
    "recharts": "^2.12.0",
    "zustand": "^4.5.0"
  },
  "devDependencies": {
    "@types/react": "^18.3.0",
    "@types/react-dom": "^18.3.0",
    "@vitejs/plugin-react": "^4.3.0",
    "autoprefixer": "^10.4.0",
    "postcss": "^8.4.0",
    "tailwindcss": "^3.4.0",
    "typescript": "^5.5.0",
    "vite": "^5.4.0",
    "vitest": "^2.0.0",
    "@testing-library/react": "^16.0.0"
  }
}
```

- [ ] **Step 2: Write `vite.config.ts`** (react plugin, `server.proxy['/api'] = 'http://localhost:8000'`), **`tsconfig.json`** (strict, bundler resolution), **`tailwind.config.js`** (darkMode: 'class', content globs), **`postcss.config.js`**, **`index.html`**, **`src/main.tsx`** (React root + Router), **`src/App.tsx`** (placeholder routes to 5 pages), **`src/styles/globals.css`** (Tailwind directives + CSS variables for light/dark).
- [ ] **Step 3: Run `cd frontend && npm install && npm run dev`.** Confirm blank app loads at `localhost:5173`.
- [ ] **Step 4: Commit** `git commit -m "chore: frontend Vite/Tailwind/React scaffold"`

---

## Phase 1 — Models, Schemas, Deps

### Task 1.1: SQLAlchemy models

**Files:**
- Create: `backend/app/models/user.py`, `category.py`, `transaction.py`, `budget.py`, `receipt.py`, `ai_cache.py`, `__init__.py`

**Interfaces:**
- Produces: ORM classes `User`, `Category`, `Transaction`, `Budget`, `Receipt`, `AIInsightCache` with columns exactly matching spec Section 1.1 (incl. `CHECK (amount > 0)`, `CHECK (monthly_limit >= 0)`). Use `mapped_column` (SQLAlchemy 2 style). Soft-delete columns present. Relationships minimal (lazy).

- [ ] **Step 1: Write `backend/app/models/transaction.py`**

```python
import decimal
from sqlalchemy import String, DECIMAL, Boolean, Date, ForeignKey, CheckConstraint, Text, Index
from sqlalchemy.orm import Mapped, mapped_column, relationship
from app.database import Base

class Transaction(Base):
    __tablename__ = "transactions"
    id: Mapped[str] = mapped_column(primary_key=True)
    user_id: Mapped[str] = mapped_column(ForeignKey("users.id"), nullable=False)
    amount: Mapped[decimal.Decimal] = mapped_column(DECIMAL(19, 4), nullable=False)
    type: Mapped[str] = mapped_column(String(10), nullable=False)
    category_id: Mapped[str] = mapped_column(ForeignKey("categories.id"), nullable=False)
    description: Mapped[str | None] = mapped_column(String(500))
    date: Mapped["datetime.date"] = mapped_column(Date, nullable=False)
    payment_method: Mapped[str | None] = mapped_column(String(50))
    notes: Mapped[str | None] = mapped_column(Text)
    is_recurring: Mapped[bool] = mapped_column(Boolean, default=False)
    recurring_frequency: Mapped[str | None] = mapped_column(String(20))
    recurring_parent_id: Mapped[str | None] = mapped_column(ForeignKey("transactions.id"))
    deleted_at: Mapped["datetime.datetime | None"] = mapped_column()
    created_at: Mapped["datetime.datetime"] = mapped_column(server_default="now()")
    updated_at: Mapped["datetime.datetime"] = mapped_column(server_default="now()")
    __table_args__ = (
        CheckConstraint("amount > 0", name="ck_transaction_amount_positive"),
        Index("ix_tx_user_date", "user_id", "date"),
    )
```

- [ ] **Step 2: Write the other 5 model files** (`User`: id, email, name, timestamps; `Category`: id, user_id, name, parent_category_id, is_default, is_custom, deleted_at, timestamps; `Budget`: id, user_id, category_id, monthly_limit `DECIMAL(19,4)` with `CheckConstraint("monthly_limit >= 0")`, month, year, deleted_at, timestamps; `Receipt`: id, user_id, transaction_id, file_path, original_filename, mime_type, file_size, created_at; `AIInsightCache`: id, user_id, query_type, query_hash, response_text, data_snapshot `JSONB`, expires_at, created_at).
- [ ] **Step 3: Write `models/__init__.py`** importing all classes.
- [ ] **Step 4: Run `cd backend && uv run python -c "import app.models; from app.database import Base; print(len(Base.metadata.tables))"`** → expects 6 tables.
- [ ] **Step 5: Commit** `git commit -m "feat: SQLAlchemy models for all tables"`

### Task 1.2: Pydantic schemas

**Files:**
- Create: `backend/app/schemas/category.py`, `transaction.py`, `budget.py`, `receipt.py`, `ai.py`, `__init__.py`

**Interfaces:**
- Produces: request/response models. Amounts typed as `Decimal` (serializes to string). `BudgetStatus` enum: on_track|warning|over.

- [ ] **Step 1: Write `schemas/transaction.py`**

```python
from decimal import Decimal
from datetime import date
from pydantic import BaseModel, ConfigDict

class TransactionCreate(BaseModel):
    amount: Decimal
    type: str  # 'income' | 'expense'
    category_id: str
    description: str | None = None
    date: date
    payment_method: str | None = None
    notes: str | None = None
    is_recurring: bool = False
    recurring_frequency: str | None = None

class TransactionOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: str
    amount: Decimal
    type: str
    category_id: str
    description: str | None
    date: date
    payment_method: str | None
    notes: str | None
    is_recurring: bool
    recurring_frequency: str | None
    recurring_parent_id: str | None
```

- [ ] **Step 2: Write remaining schemas** (CategoryCreate/Out, BudgetCreate/Out with `status: str` computed field, ReceiptOut, AIAskRequest/AIAskResponse, InsightCard).
- [ ] **Step 3: Commit** `git commit -m "feat: Pydantic request/response schemas"`

### Task 1.3: Deps (get_current_user constant)

**Files:**
- Create: `backend/app/api/__init__.py`, `backend/app/api/deps.py`

**Interfaces:**
- Produces: `get_current_user_id() -> str` async dependency returning `settings.default_user_id`. `get_db()` re-exports `get_session`.

- [ ] **Step 1: Write `backend/app/api/deps.py`**

```python
from app.config import get_settings
from app.database import get_session
from sqlalchemy.ext.asyncio import AsyncSession

async def get_current_user_id() -> str:
    return get_settings().default_user_id

async def get_db() -> AsyncSession:
    async for s in get_session():
        yield s
```

- [ ] **Step 2: Commit** `git commit -m "feat: auth deps returning constant user id"`

---

## Phase 2 — Categories (backend + tests)

### Task 2.1: Category service (delete cascade + guards)

**Files:**
- Create: `backend/app/services/categories.py`
- Test: `backend/tests/test_categories.py`

**Interfaces:**
- Consumes: `Category` model, `Budget` model, `get_session`.
- Produces: `soft_delete_category(db, user_id, category_id)`, `restore_category(db, user_id, category_id)`, `create_category(db, user_id, name, parent_id)`, `validate_not_default(category)`, `validate_depth(parent_id)`.

- [ ] **Step 1: Write failing test for default-category guard + depth limit + cascade**

```python
import pytest
from app.services.categories import soft_delete_category, create_category
from app.models.category import Category

async def test_cannot_delete_default_category(db, seeded_categories):
    food = seeded_categories["Food"]
    with pytest.raises(ValueError):  # 400 mapped in router
        await soft_delete_category(db, "00000000-0000-0000-0000-000000000001", food.id)

async def test_depth_limit_blocks_grandchild(db, seeded_categories):
    transport = seeded_categories["Transport"]
    child = await create_category(db, "00000000-0000-0000-0000-000000000001", "Metro", transport.id)
    with pytest.raises(ValueError):
        await create_category(db, "00000000-0000-0000-0000-000000000001", "Express", child.id)

async def test_delete_cascades_budgets(db, seeded_categories, make_budget):
    food = seeded_categories["Food"]
    b = await make_budget(food.id)
    await soft_delete_category(db, "00000000-0000-0000-0000-000000000001", food.id)
    await db.refresh(b)
    assert b.deleted_at is not None
```

- [ ] **Step 2: Run `pytest backend/tests/test_categories.py -v`** → FAIL (module/func not found).
- [ ] **Step 3: Write `services/categories.py`**

```python
from sqlalchemy import select, update
from app.models.category import Category
from app.models.budget import Budget

MAX_DEPTH = 2  # top-level + one child

async def _depth(db, category_id):
    cat = (await db.execute(select(Category).where(Category.id == category_id))).scalar_one()
    return 1 if cat.parent_category_id is None else 2

async def validate_not_default(category: Category):
    if category.is_default:
        raise ValueError("Cannot delete a default category")

async def create_category(db, user_id, name, parent_id=None):
    if parent_id is not None:
        parent = (await db.execute(select(Category).where(Category.id == parent_id))).scalar_one()
        if parent.parent_category_id is not None:
            raise ValueError("Subcategory depth limit exceeded (max 2 levels)")
    cat = Category(user_id=user_id, name=name, parent_category_id=parent_id, is_custom=True)
    db.add(cat); await db.flush(); return cat

async def soft_delete_category(db, user_id, category_id):
    cat = (await db.execute(select(Category).where(Category.id == category_id, Category.user_id == user_id))).scalar_one()
    validate_not_default_sync(cat)
    cat.deleted_at = _now()
    await db.execute(
        update(Budget).where(Budget.category_id == category_id, Budget.user_id == user_id)
        .values(deleted_at=_now())
    )
    await db.flush()

async def restore_category(db, user_id, category_id):
    cat = (await db.execute(select(Category).where(Category.id == category_id, Category.user_id == user_id))).scalar_one()
    cat.deleted_at = None
    await db.flush()
```

- [ ] **Step 4: Run tests → PASS.**
- [ ] **Step 5: Commit** `git commit -m "feat: category service with delete cascade and guards"`

### Task 2.2: Categories API router

**Files:**
- Create: `backend/app/api/categories.py`
- Modify: `backend/app/main.py` (include router)

**Interfaces:**
- Consumes: `services.categories.*`, `get_current_user_id`, `get_db`.
- Produces: mounted router `/api/v1/categories`.

- [ ] **Step 1: Write router** with GET (filter `include_deleted`), POST (create), PATCH (update name/parent), DELETE (soft-delete, map `ValueError` → 400), POST `/{id}/restore`.
- [ ] **Step 2: Wire into `main.py`:** `from app.api import categories; app.include_router(categories.router, prefix="/api/v1")`.
- [ ] **Step 3: Smoke test** `curl -X POST /api/v1/categories -d '{"name":"Side Hustle"}'` → 201.
- [ ] **Step 4: Commit** `git commit -m "feat: categories API router"`

---

## Phase 3 — Transactions (backend + tests)

### Task 3.1: Transaction service (CRUD, soft-delete, trash)

**Files:**
- Create: `backend/app/services/transactions.py`
- Test: `backend/tests/test_transactions_smoke.py` (added to plan scope; keep minimal — math lives in aggregation/recurring)

**Interfaces:**
- Produces: `create_transaction(db, user_id, data)`, `soft_delete_transaction(db, user_id, id)`, `restore_transaction(db, user_id, id)`, `list_transactions(db, user_id, filters)` returning page + rows.

- [ ] **Step 1: Write `services/transactions.py`** with the four functions. Soft-delete sets `deleted_at`. List query applies filters (`date_from/to`, `category_id`, `type`, `amount_min/max`, `payment_method`, `is_recurring`, `recurring_only` = template filter, `sort`). Exclude `deleted_at IS NOT NULL` unless `include_deleted`.
- [ ] **Step 2: Write a smoke test** for create + soft-delete + restore.
- [ ] **Step 3: Run tests → PASS; commit** `git commit -m "feat: transaction service CRUD + soft delete"`

### Task 3.2: Transactions API router

**Files:**
- Create: `backend/app/api/transactions.py`
- Modify: `backend/app/main.py`

**Interfaces:**
- Produces: `/api/v1/transactions` (GET list w/ recurring_only, POST), `/{id}` (GET, PATCH `?scope=this|future`, DELETE `?scope=this|future`, POST `/{id}/restore`), `/trash` (GET), `/recurring-series` (GET).

> `scope=future` delegates to `services.recurring.apply_scope_to_series` (built in Phase 4). For Task 3.2, wire the param and call the function; it must exist by Phase 4.

- [ ] **Step 1: Write router** covering all routes; PATCH/DELETE accept `scope` query param and call `recurring.apply_scope_to_series` when `scope=future`.
- [ ] **Step 2: Wire into `main.py`.**
- [ ] **Step 3: Smoke test** create + list + soft-delete + trash.
- [ ] **Step 4: Commit** `git commit -m "feat: transactions API router with scope + trash"`

---

## Phase 4 — Recurring (backend + tests) — CRITICAL MATH

### Task 4.1: Recurring service + tests

**Files:**
- Create: `backend/app/services/recurring.py`
- Test: `backend/tests/test_recurring.py`

**Interfaces:**
- Consumes: `Transaction` model.
- Produces: `is_template(t)`, `generate_future_instances(db, user_id, template, months_ahead=12)`, `apply_scope_to_series(db, user_id, transaction_id, scope, op)` where op ∈ {patch, delete}.

- [ ] **Step 1: Write failing tests**

```python
from datetime import date, timedelta
from app.services.recurring import generate_future_instances, is_template

async def test_is_template(db, make_template_tx):
    t = make_template_tx  # recurring_parent_id=None, frequency='monthly'
    assert is_template(t) is True

async def test_generates_12_monthly_instances(db, make_template_tx):
    t = make_template_tx
    created = await generate_future_instances(db, "00000000-0000-0000-0000-000000000001", t, months_ahead=12)
    assert len(created) == 12
    # all instances reference the template
    assert all(c.recurring_parent_id == t.id for c in created)
    # dates are one month apart
    dates = sorted(c.date for c in created)
    assert (dates[1] - dates[0]) >= timedelta(days=27)

async def test_scope_future_deletes_series(db, make_template_tx, generate_12):
    # generate_12 creates 12 instances for the template
    await apply_scope_to_series(db, UID, make_template_tx.id, "future", "delete")
    remaining = (await db.execute(select(Transaction).where(Transaction.recurring_parent_id == make_template_tx.id))).scalars().all()
    assert all(r.deleted_at is not None for r in remaining)
```

- [ ] **Step 2: Run → FAIL.**
- [ ] **Step 3: Implement `services/recurring.py`**

```python
from datetime import date, timedelta
import calendar

FREQ_DELTAS = {"weekly": timedelta(days=7), "monthly": "month", "yearly": "year"}

def is_template(t) -> bool:
    return t.recurring_parent_id is None and t.recurring_frequency is not None

def _add_month(d: date, n: int) -> date:
    month = d.month - 1 + n
    year = d.year + month // 12
    month = month % 12 + 1
    day = min(d.day, calendar.monthrange(year, month)[1])
    return date(year, month, day)

def _next_date(d: date, freq: str) -> date:
    if freq == "weekly":
        return d + timedelta(days=7)
    if freq == "monthly":
        return _add_month(d, 1)
    if freq == "yearly":
        return _add_month(d, 12)
    raise ValueError(f"Unknown frequency: {freq}")

async def generate_future_instances(db, user_id, template, months_ahead=12):
    created = []
    today = date.today()
    cursor = template.date
    count = 0
    while count < months_ahead:
        cursor = _next_date(cursor, template.recurring_frequency)
        if cursor <= today:
            continue
        inst = Transaction(
            user_id=user_id, amount=template.amount, type=template.type,
            category_id=template.category_id, description=template.description,
            date=cursor, payment_method=template.payment_method,
            is_recurring=True, recurring_frequency=template.recurring_frequency,
            recurring_parent_id=template.id,
        )
        db.add(inst); created.append(inst); count += 1
    await db.flush()
    return created

async def apply_scope_to_series(db, user_id, transaction_id, scope, op):
    t = (await db.execute(select(Transaction).where(Transaction.id == transaction_id))).scalar_one()
    if scope == "this":
        targets = [t]
    else:  # future: template + all future instances (date >= today)
        today = date.today()
        parent = t if is_template(t) else t.recurring_parent_id
        q = select(Transaction).where(
            (Transaction.id == parent) | (Transaction.recurring_parent_id == parent),
            Transaction.date >= today,
        )
        targets = list((await db.execute(q)).scalars().all())
    if op == "delete":
        for r in targets:
            r.deleted_at = _now()
    else:  # patch handled by caller; here we mark which rows to patch
        return targets
    await db.flush()
    return targets
```

- [ ] **Step 4: Run `pytest backend/tests/test_recurring.py -v` → PASS.**
- [ ] **Step 5: Commit** `git commit -m "feat: recurring generation + scope fan-out (tested)"`

### Task 4.2: Recurring generator background task

**Files:**
- Create: `backend/app/tasks/recurring_generator.py`
- Modify: `backend/app/main.py` (start scheduler in lifespan)

**Interfaces:**
- Consumes: `generate_future_instances`, all templates.
- Produces: scheduled job (daily) that tops up future instances for every template.

```python
from apscheduler.schedulers.asyncio import AsyncIOScheduler
scheduler = AsyncIOScheduler()

async def top_up_all():
    async for db in get_session():
        templates = (await db.execute(select(Transaction).where(Transaction.recurring_parent_id.is_(None), Transaction.recurring_frequency.isnot(None)))).scalars().all()
        for t in templates:
            await generate_future_instances(db, t.user_id, t, months_ahead=12)

def start_scheduler():
    scheduler.add_job(top_up_all, "interval", days=1)
    scheduler.start()
```

- [ ] **Step 1: Write task; call `start_scheduler()` in `main.py` lifespan startup.**
- [ ] **Step 2: Commit** `git commit -m "feat: daily recurring generator scheduler"`

---

## Phase 5 — Budgets (backend + tests) — CRITICAL MATH

### Task 5.1: Budget service (progress + status) + tests

**Files:**
- Create: `backend/app/services/budgets.py`
- Test: `backend/tests/test_budget_calc.py`

**Interfaces:**
- Consumes: `Budget`, `Transaction`, aggregation helpers.
- Produces: `upsert_budget(db, user_id, category_id, month, year, limit)`, `compute_budget_progress(db, user_id, month, year)` → list of `{category_id, monthly_limit, spent, status}` where status ∈ {on_track, warning, over}.

**Status rule (copy verbatim):** spent/limit < 0.8 → on_track; 0.8 ≤ ratio < 1.0 → warning; ratio ≥ 1.0 → over. Use `Decimal` throughout; never float.

- [ ] **Step 1: Write failing tests**

```python
from decimal import Decimal
from app.services.budgets import compute_budget_progress

async def test_status_thresholds(db, seeded_categories, make_budget, make_expense):
    food = seeded_categories["Food"]
    await make_budget(food.id, Decimal("1000"))
    await make_expense(food.id, Decimal("500"), month=8, year=2026)   # 0.5 -> on_track
    await make_expense(food.id, Decimal("300"), month=8, year=2026)   # 0.8 -> warning
    rows = await compute_budget_progress(db, UID, 8, 2026)
    food_row = next(r for r in rows if r["category_id"] == food.id)
    assert food_row["status"] == "warning"

async def test_over_budget(db, seeded_categories, make_budget, make_expense):
    food = seeded_categories["Food"]
    await make_budget(food.id, Decimal("100"))
    await make_expense(food.id, Decimal("101"), month=8, year=2026)
    rows = await compute_budget_progress(db, UID, 8, 2026)
    assert next(r for r in rows if r["category_id"] == food.id)["status"] == "over"
```

- [ ] **Step 2: Run → FAIL.**
- [ ] **Step 3: Implement `services/budgets.py`**

```python
from decimal import Decimal
from sqlalchemy import select, func

def _status(spent: Decimal, limit: Decimal) -> str:
    if limit <= 0:
        return "over" if spent > 0 else "on_track"
    ratio = spent / limit
    if ratio >= Decimal("1.0"):
        return "over"
    if ratio >= Decimal("0.8"):
        return "warning"
    return "on_track"

async def compute_budget_progress(db, user_id, month, year):
    spent_q = (
        select(Transaction.category_id, func.coalesce(func.sum(Transaction.amount), 0).label("spent"))
        .where(Transaction.user_id == user_id, Transaction.type == "expense",
               func.extract("month", Transaction.date) == month,
               func.extract("year", Transaction.date) == year,
               Transaction.deleted_at.is_(None))
        .group_by(Transaction.category_id)
    ).subquery()
    budgets = (await db.execute(
        select(Budget, spent_q.c.spent)
        .outerjoin(spent_q, Budget.category_id == spent_q.c.category_id)
        .where(Budget.user_id == user_id, Budget.month == month, Budget.year == year,
               Budget.deleted_at.is_(None))
    )).all()
    return [
        {"category_id": b.category_id, "monthly_limit": b.monthly_limit,
         "spent": Decimal(str(spent or 0)), "status": _status(Decimal(str(spent or 0)), b.monthly_limit)}
        for b, spent in budgets
    ]

async def upsert_budget(db, user_id, category_id, month, year, limit):
    existing = (await db.execute(
        select(Budget).where(Budget.user_id == user_id, Budget.category_id == category_id,
                             Budget.month == month, Budget.year == year)
    )).scalar_one_or_none()
    if existing:
        existing.monthly_limit = limit
        existing.deleted_at = None
        return existing
    b = Budget(user_id=user_id, category_id=category_id, month=month, year=year, monthly_limit=limit)
    db.add(b); await db.flush(); return b
```

- [ ] **Step 4: Run `pytest backend/tests/test_budget_calc.py -v` → PASS.**
- [ ] **Step 5: Commit** `git commit -m "feat: budget progress + status calc (tested)"`

### Task 5.2: Budgets API router

**Files:**
- Create: `backend/app/api/budgets.py`
- Modify: `backend/app/main.py`

- [ ] **Step 1: Write router** GET `/budgets?month&year` (calls `compute_budget_progress`), POST `/budgets` (upsert), PATCH `/budgets/{id}` (update limit + restore), DELETE `/budgets/{id}` (soft-delete).
- [ ] **Step 2: Wire into `main.py`; smoke test.**
- [ ] **Step 3: Commit** `git commit -m "feat: budgets API router"`

---

## Phase 6 — Aggregation + Dashboard (backend + tests) — CRITICAL MATH

### Task 6.1: Aggregation service + tests

**Files:**
- Create: `backend/app/services/aggregation.py`
- Test: `backend/tests/test_aggregation.py`

**Interfaces:**
- Produces: `get_monthly_summary(db, user_id, month, year)`, `get_spending_by_category(db, user_id, month, year)`, `get_spending_trend(db, user_id, months)`, `compare_months(db, user_id, m1, y1, m2, y2)`. All return `Decimal` values, never float. `savings_rate = (income - expenses) / income` (guard divide-by-zero → `Decimal("0")`).

- [ ] **Step 1: Write failing tests**

```python
from decimal import Decimal
from app.services.aggregation import get_monthly_summary, get_spending_by_category, compare_months

async def test_summary_totals(db, make_income, make_expense):
    await make_income(Decimal("10000"), 8, 2026)
    await make_expense(Decimal("4000"), 8, 2026, cat="Food")
    await make_expense(Decimal("1000"), 8, 2026, cat="Transport")
    s = await get_monthly_summary(db, UID, 8, 2026)
    assert s["income"] == Decimal("10000")
    assert s["expenses"] == Decimal("5000")
    assert s["savings"] == Decimal("5000")
    assert s["savings_rate"] == Decimal("0.5")

async def test_savings_rate_no_income(db, make_expense):
    await make_expense(Decimal("500"), 8, 2026, cat="Food")
    s = await get_monthly_summary(db, UID, 8, 2026)
    assert s["savings_rate"] == Decimal("0")

async def test_spending_by_category(db, make_expense):
    await make_expense(Decimal("4000"), 8, 2026, cat="Food")
    await make_expense(Decimal("1000"), 8, 2026, cat="Transport")
    rows = await get_spending_by_category(db, UID, 8, 2026)
    food = next(r for r in rows if r["category"] == "Food")
    assert food["total"] == Decimal("4000")

async def test_compare_months(db, make_expense):
    await make_expense(Decimal("1000"), 7, 2026, cat="Food")
    await make_expense(Decimal("3000"), 8, 2026, cat="Food")
    c = await compare_months(db, UID, 7, 2026, 8, 2026)
    assert c["delta"] == Decimal("2000")
```

- [ ] **Step 2: Run → FAIL.**
- [ ] **Step 3: Implement `services/aggregation.py`**

```python
from decimal import Decimal
from sqlalchemy import select, func

ZERO = Decimal("0")

async def get_monthly_summary(db, user_id, month, year):
    income = (await db.execute(
        select(func.coalesce(func.sum(Transaction.amount), 0))
        .where(Transaction.user_id == user_id, Transaction.type == "income",
               func.extract("month", Transaction.date) == month,
               func.extract("year", Transaction.date) == year,
               Transaction.deleted_at.is_(None))
    )).scalar() or ZERO
    expenses = (await db.execute(
        select(func.coalesce(func.sum(Transaction.amount), 0))
        .where(Transaction.user_id == user_id, Transaction.type == "expense",
               func.extract("month", Transaction.date) == month,
               func.extract("year", Transaction.date) == year,
               Transaction.deleted_at.is_(None))
    )).scalar() or ZERO
    savings = income - expenses
    rate = (savings / income) if income > 0 else ZERO
    return {"income": Decimal(str(income)), "expenses": Decimal(str(expenses)),
            "savings": Decimal(str(savings)), "savings_rate": Decimal(str(rate))}

async def get_spending_by_category(db, user_id, month, year):
    rows = (await db.execute(
        select(Category.name, func.coalesce(func.sum(Transaction.amount), 0).label("total"))
        .join(Transaction, Transaction.category_id == Category.id)
        .where(Transaction.user_id == user_id, Transaction.type == "expense",
               func.extract("month", Transaction.date) == month,
               func.extract("year", Transaction.date) == year,
               Transaction.deleted_at.is_(None))
        .group_by(Category.name)
    )).all()
    return [{"category": name, "total": Decimal(str(total))} for name, total in rows]

async def get_spending_trend(db, user_id, months):
    rows = (await db.execute(
        select(func.extract("year", Transaction.date).label("y"),
               func.extract("month", Transaction.date).label("m"),
               func.coalesce(func.sum(Transaction.amount), 0).label("total"))
        .where(Transaction.user_id == user_id, Transaction.type == "expense",
               Transaction.deleted_at.is_(None))
        .group_by("y", "m").order_by("y", "m")
    )).all()
    return [{"year": int(y), "month": int(m), "total": Decimal(str(total))} for y, m, total in rows][-months:]

async def compare_months(db, user_id, m1, y1, m2, y2):
    def _sum(m, y):
        return (await db.execute(
            select(func.coalesce(func.sum(Transaction.amount), 0))
            .where(Transaction.user_id == user_id, Transaction.type == "expense",
                   func.extract("month", Transaction.date) == m,
                   func.extract("year", Transaction.date) == y,
                   Transaction.deleted_at.is_(None))
        )).scalar() or ZERO
    a = Decimal(str(await _sum(m1, y1)))
    b = Decimal(str(await _sum(m2, y2)))
    return {"month1_total": a, "month2_total": b, "delta": b - a}

# NOTE: roll-up to top-level category for charts uses Category.parent_category_id;
# join and coalesce(parent.name, category.name) as display group when needed.
```

- [ ] **Step 4: Run `pytest backend/tests/test_aggregation.py -v` → PASS.**
- [ ] **Step 5: Commit** `git commit -m "feat: aggregation functions (tested, Decimal-only)"`

### Task 6.2: Dashboard API router

**Files:**
- Create: `backend/app/api/dashboard.py`
- Modify: `backend/app/main.py`

- [ ] **Step 1: Write router** with the 5 GET endpoints from spec Section 3.4, each calling the matching aggregation/budget function. Amounts returned as `Decimal` (string in JSON).
- [ ] **Step 2: Wire into `main.py`; smoke test each endpoint.**
- [ ] **Step 3: Commit** `git commit -m "feat: dashboard API router"`

---

## Phase 7 — CSV Import/Export (backend + tests)

### Task 7.1: CSV export + import services + tests

**Files:**
- Create: `backend/app/services/csv_export.py`, `csv_import.py`
- Test: `backend/tests/test_csv.py`

**Interfaces:**
- Produces: `export_transactions_csv(db, user_id, filters) -> str`, `preview_csv(contents: str) -> {mapping, row_count, errors}`, `import_csv(db, user_id, parsed_rows) -> int (inserted)`.

**Import flow:** `preview_csv` parses headers, proposes column mapping (date, amount, type, category, description), returns row count + errors. **No DB writes.** `import_csv` takes already-parsed rows.

- [ ] **Step 1: Write failing tests**

```python
def test_export_csv_contains_rows(seed_csv_transactions):
    csv_text = export_transactions_csv(seed_csv_transactions["db"], UID, {})
    assert "amount" in csv_text and csv_text.count("\n") >= 2

def test_preview_no_db_write():
    contents = "date,amount,type,category\n2026-08-01,100,expense,Food\n"
    preview = preview_csv(contents)
    assert preview["row_count"] == 1
    assert preview["errors"] == []
    assert preview["mapping"]["date"] == "date"

def test_import_inserts_rows(db, parsed_rows):
    n = import_csv(db, UID, parsed_rows)
    assert n == len(parsed_rows)
```

- [ ] **Step 2: Run → FAIL.**
- [ ] **Step 3: Implement both services** (use stdlib `csv`; map category name → id via lookup; resolve `type` to income/expense; amounts to `Decimal`).
- [ ] **Step 4: Run `pytest backend/tests/test_csv.py -v` → PASS.**
- [ ] **Step 5: Commit** `git commit -m "feat: CSV export + preview/import (tested)"`

### Task 7.2: Import/Export API router

**Files:**
- Create: `backend/app/api/import_export.py`
- Modify: `backend/app/main.py`

- [ ] **Step 1: Write router** GET `/export/csv?date_from&date_to` (returns `StreamingResponse` with `text/csv`), POST `/import/csv/preview` (multipart → `preview_csv`, returns JSON), POST `/import/csv/confirm` (body = parsed rows from preview → `import_csv`).
- [ ] **Step 2: Wire into `main.py`; smoke test export returns CSV.**
- [ ] **Step 3: Commit** `git commit -m "feat: CSV import/export API router"`

---

## Phase 8 — Receipts (backend)

### Task 8.1: Receipts service + API

**Files:**
- Create: `backend/app/services/receipts.py`, `backend/app/api/receipts.py`
- Modify: `backend/app/main.py`

**Interfaces:**
- Produces: `save_receipt(db, user_id, transaction_id, file, filename)` → writes to `settings.receipts_dir`, creates `Receipt` row; `serve_receipt(db, receipt_id)` → path; `delete_receipt(db, receipt_id)`.

- [ ] **Step 1: Implement service** (ensure `os.makedirs(receipts_dir, exist_ok=True)`; store relative `file_path`; one-or-many receipts per transaction allowed via FK).
- [ ] **Step 2: Write router** POST `/receipts` (multipart: transaction_id + file), GET `/receipts/{id}` (FileResponse inline), DELETE `/receipts/{id}`.
- [ ] **Step 3: Wire into `main.py`; upload a test image, fetch it back.**
- [ ] **Step 4: Commit** `git commit -m "feat: receipt upload/serve/delete (local storage)"`

---

## Phase 9 — AI (backend + tests) — CRITICAL

### Task 9.1: AI client + cache + tests

**Files:**
- Create: `backend/app/services/ai_client.py`
- Test: `backend/tests/test_ai_cache.py`

**Interfaces:**
- Consumes: aggregation functions, Anthropic SDK.
- Produces: `ask_flux(db, user_id, question, month, year) -> str`, `get_insights(db, user_id, month, year) -> list[InsightCard]`, `cache_get/db` helpers. **Claude receives only computed numbers (JSON snapshot), never raw transactions.**

**Cache rule:** keyed by `(user_id, query_type, query_hash)`; `expires_at = now + 1 day`. Recompute only on miss or expiry.

- [ ] **Step 1: Write failing test** for cache hit/miss:

```python
from app.services.ai_client import _cache_key, get_cached_or_compute

def test_cache_key_stable():
    assert _cache_key("u1", "spending", {"month": 8}) == _cache_key("u1", "spending", {"month": 8})

async def test_cache_miss_then_hit(db, monkeypatch):
    calls = []
    async def fake_compute(*a, **k):
        calls.append(1); return "answer"
    r1 = await get_cached_or_compute(db, "u1", "q", {"m": 8}, fake_compute)
    r2 = await get_cached_or_compute(db, "u1", "q", {"m": 8}, fake_compute)
    assert r1 == r2 == "answer"
    assert len(calls) == 1  # computed once
```

- [ ] **Step 2: Run → FAIL.**
- [ ] **Step 3: Implement `services/ai_client.py`**

```python
import hashlib, json
from datetime import datetime, timedelta
from sqlalchemy import select
from app.models.ai_cache import AIInsightCache
from app.config import get_settings

def _cache_key(user_id, query_type, params):
    h = hashlib.sha256(json.dumps(params, sort_keys=True).encode()).hexdigest()
    return user_id, query_type, h

async def get_cached_or_compute(db, user_id, query_type, params, compute_fn):
    _, _, h = _cache_key(user_id, query_type, params)
    row = (await db.execute(
        select(AIInsightCache).where(AIInsightCache.user_id == user_id,
                                     AIInsightCache.query_type == query_type,
                                     AIInsightCache.query_hash == h,
                                     AIInsightCache.expires_at > datetime.utcnow())
    )).scalar_one_or_none()
    if row:
        return row.response_text
    text = await compute_fn()
    cache = AIInsightCache(user_id=user_id, query_type=query_type, query_hash=h,
                           response_text=text, data_snapshot=params,
                           expires_at=datetime.utcnow() + timedelta(days=1))
    db.add(cache); await db.flush()
    return text

async def ask_flux(db, user_id, question, month, year):
    # 1. compute aggregates in Python (NEVER hand raw transactions to Claude)
    summary = await get_monthly_summary(db, user_id, month, year)
    by_cat = await get_spending_by_category(db, user_id, month, year)
    snapshot = {"summary": {k: str(v) for k, v in summary.items()}, "by_category": [{ "category": r["category"], "total": str(r["total"]) } for r in by_cat]}

    async def _call():
        client = Anthropic(api_key=get_settings().anthropic_api_key)
        resp = client.messages.create(
            model="claude-opus-4-5", max_tokens=512,
            system="You are Flux, a personal-finance assistant. You receive PRE-COMPUTED numbers only. Never do arithmetic. Phrase a concise natural-language answer.",
            messages=[{"role": "user", "content": f"Question: {question}\nComputed data (JSON): {json.dumps(snapshot)}"}],
        )
        return resp.content[0].text
    return await get_cached_or_compute(db, user_id, "ask", {"q": question, "m": month, "y": year}, _call)
```

- [ ] **Step 4: Run `pytest backend/tests/test_ai_cache.py -v` → PASS.**
- [ ] **Step 5: Commit** `git commit -m "feat: AI client with computed-then-interpret cache (tested)"`

### Task 9.2: AI API router (ask + insights)

**Files:**
- Create: `backend/app/api/ai.py`
- Modify: `backend/app/main.py`

- [ ] **Step 1: Write router** POST `/ai/ask` (body `{question, context_month, context_year}` → `ask_flux`), GET `/ai/insights?month&year` → `get_insights` (3 card types: spending / budget warning / positive; each computed then phrased via Claude, cached daily).
- [ ] **Step 2: Wire into `main.py`; smoke test `/ai/ask` with a stubbed Anthropic key returns computed answer.
- [ ] **Step 3: Commit** `git commit -m "feat: AI ask + insights API router"`

---

## Phase 10 — Frontend (per screen)

> Frontend tasks build the typed `api.ts` first, then per-page components. Use `utils/format.ts` to render `Decimal` strings as ₹. Framer Motion on cards.

### Task 10.1: API service layer + types + format utils

**Files:**
- Create: `frontend/src/services/api.ts`, `frontend/src/types/index.ts`, `frontend/src/utils/format.ts`, `frontend/src/utils/chartColors.ts`, `frontend/src/store/useAppStore.ts`

- [ ] **Step 1: Write `types/index.ts`** mirroring backend schemas (Transaction, Category, Budget, BudgetProgress, DashboardSummary, InsightCard, AIAskResponse).
- [ ] **Step 2: Write `services/api.ts`** — axios instance (`baseURL = import.meta.env.VITE_API_BASE`), typed functions: `listTransactions(filters)`, `createTransaction`, `updateTransaction(id, scope)`, `deleteTransaction(id, scope)`, `restoreTransaction`, `listCategories`, `createCategory`, `deleteCategory`, `restoreCategory`, `listBudgets(m,y)`, `upsertBudget`, `listDashboardSummary(m,y)`, `listSpendingByCategory(m,y)`, `listSpendingTrend(n)`, `listBudgetProgress(m,y)`, `askFlux(q,m,y)`, `listInsights(m,y)`, `exportCsv`, `previewImport`, `confirmImport`, `uploadReceipt`, `listRecurringSeries`.
- [ ] **Step 3: Write `utils/format.ts`** — `formatINR(amount: string|number): string` (₹ prefix, Indian grouping), `formatDate`, `formatPercent`.
- [ ] **Step 4: Write `utils/chartColors.ts`** — palette array (brand-neutral), `chartColor(i)`.
- [ ] **Step 5: Write `store/useAppStore.ts`** — Zustand store for theme + global UI state.
- [ ] **Step 6: Commit** `git commit -m "feat: frontend api service, types, format + chart utils"`

### Task 10.2: App shell + theme + routing + layout

**Files:**
- Create: `frontend/src/hooks/useTheme.ts`, `frontend/src/components/layout/Header.tsx`, `Sidebar.tsx`, `ThemeToggle.tsx`, `frontend/src/components/ui/Card.tsx`, `Button.tsx`, `Modal.tsx`
- Modify: `frontend/src/App.tsx`

- [ ] **Step 1: Implement `useTheme`** (toggles `dark` class on `<html>`, persists to localStorage via `services/storage.ts`).
- [ ] **Step 2: Build `Header` (logo, ThemeToggle), `Sidebar` (nav: Dashboard, Transactions, Budgets, Ask Flux, Settings), `Card`/`Button`/`Modal` glassmorphism primitives.
- [ ] **Step 3: Wire `App.tsx` routes to the 5 pages (placeholders OK for now).
- [ ] **Step 4: Commit** `git commit -m "feat: app shell, theme toggle, layout, ui primitives"`

### Task 10.3: Dashboard page + charts

**Files:**
- Create: `frontend/src/pages/Dashboard.tsx`, `frontend/src/components/dashboard/StatCard.tsx`, `RecentTransactions.tsx`, `components/charts/SpendingByCategory.tsx`, `TrendLine.tsx`, `BudgetProgress.tsx`, `components/ai/InsightCard.tsx`

- [ ] **Step 1: Implement `StatCard`** (label, value via `formatINR`, Framer Motion count-up).
- [ ] **Step 2: Build charts** with Recharts: `SpendingByCategory` (pie/bar), `TrendLine` (line), `BudgetProgress` (progress bars, status color). Use `chartColors.ts`.
- [ ] **Step 3: Build `Dashboard.tsx`** — fetch summary, by-category, trend, budget-progress, recent, insights; lay out grid with Framer Motion.
- [ ] **Step 4: Commit** `git commit -m "feat: dashboard page with charts and insight cards"`

### Task 10.4: Transactions page

**Files:**
- Create: `frontend/src/pages/Transactions.tsx`, `frontend/src/components/transactions/TransactionForm.tsx`, `TransactionList.tsx`, `TransactionFilters.tsx`, `TrashView.tsx`

- [ ] **Step 1: Build `TransactionForm`** (amount as string input, category select from `listCategories`, recurring toggle + frequency, receipt upload). On submit calls `createTransaction`.
- [ ] **Step 2: Build `TransactionFilters`** (date range, category, amount range, payment method, recurring_only) → drives `listTransactions`.
- [ ] **Step 3: Build `TransactionList`** (sort, edit with `scope` choice modal, soft-delete with scope, restore from trash) and `TrashView`.
- [ ] **Step 4: Build `Transactions.tsx`** page composing the above.
- [ ] **Step 5: Commit** `git commit -m "feat: transactions page with filters, form, trash/undo"`

### Task 10.5: Budgets page

**Files:**
- Create: `frontend/src/pages/Budgets.tsx`, `frontend/src/components/budgets/BudgetForm.tsx`, `BudgetCard.tsx`, `BudgetList.tsx`

- [ ] **Step 1: Build `BudgetForm`** (category select, month/year, limit) → `upsertBudget`.
- [ ] **Step 2: Build `BudgetCard`** (limit, spent, progress bar colored by status on_track/warning/over) + `BudgetList`.
- [ ] **Step 3: Build `Budgets.tsx`.
- [ ] **Step 4: Commit** `git commit -m "feat: budgets page with progress + status"`

### Task 10.6: Ask Flux page

**Files:**
- Create: `frontend/src/pages/AskFlux.tsx`, `frontend/src/components/ai/AskFluxChat.tsx`, `frontend/src/hooks/useAI.ts`

- [ ] **Step 1: Implement `useAI`** (calls `askFlux`, manages message list).
- [ ] **Step 2: Build `AskFluxChat`** (input + message thread, loading state, Framer Motion entrance).
- [ ] **Step 3: Build `AskFlux.tsx`.
- [ ] **Step 4: Commit** `git commit -m "feat: Ask Flux chat page"`

### Task 10.7: Settings page

**Files:**
- Create: `frontend/src/pages/Settings.tsx`, `frontend/src/components/transactions/RecurringManager.tsx` (uses `listRecurringSeries`)

- [ ] **Step 1: Build `Settings.tsx`** — theme toggle, category management (restore deleted via `restoreCategory`), CSV export button (`exportCsv`), CSV import flow (`previewImport` → show mapping/errors → `confirmImport`), recurring manager list.
- [ ] **Step 2: Commit** `git commit -m "feat: settings page (categories, import/export, recurring manager)"`

### Task 10.8: README + final verification

**Files:**
- Create/Modify: `README.md` (root)

- [ ] **Step 1: Write `README.md`** with setup (docker compose, backend uv/pytest, frontend npm), API base URL, env vars, run instructions, test commands — per spec Section 7.
- [ ] **Step 2: Run full backend suite `cd backend && uv run pytest` → all PASS.
- [ ] **Step 3: Run `cd frontend && npm run build` → succeeds.
- [ ] **Step 4: Commit** `git commit -m "docs: README with setup/run/test instructions"`

---

## Self-Review (plan vs spec)

1. **Spec coverage:** Schema ✓ (Phase 0.1/1.1, incl. CHECK constraints + dropped subcategory_id/receipt_url), folder structure ✓ (all dirs created across phases), API routes ✓ (every route from Section 3 mapped: categories, transactions+recurring-series+scope, budgets, dashboard×5, ai×2, receipts×3, import/export×3), core features ✓ (Phase 2–9), AI architecture ✓ (Phase 9, computed-then-interpret), frontend design ✓ (Phase 10.2/10.3), docker/env ✓ (0.1), testing ✓ (6 test files, math-heavy).
2. **Placeholder scan:** No "TBD"/"TODO". Tests contain real code. Services with real implementations shown for all critical-math tasks. Frontend tasks specify exact files + functions (no "add validation" hand-waving).
3. **Type consistency:** `Decimal` used backend→frontend as string throughout. `User_ID = "00000000-0000-0000-0000-000000000001"` constant matches `.env.example` and migration. Recurring template definition used identically in Phase 1.1 (model), Phase 4.1 (`is_template`), Phase 3.2 (scope wiring). Budget status enum values `on_track|warning|over` match across 5.1/5.2/10.5.

**Open items resolved during spec review (already in spec, reflected here):** subcategory_id/receipt_url removed; CHECK constraints added; explicit seed user id; template/instance definition; default-category + depth guards in service layer.
