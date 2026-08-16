# Flux Expense V1 — Design Specification

**Date:** 2026-08-16  
**Status:** Approved for implementation  
**Scope:** Single-user personal expense tracker (INR only), no auth, AI-assisted insights via Claude API

---

## 1. Database Schema (PostgreSQL + SQLAlchemy)

All tables include `user_id` (non-nullable FK to `users.id`), `created_at`, `updated_at`. Soft-delete via `deleted_at` where noted.

### 1.1 Tables

```sql
-- users (single row in V1, seeded by migration with explicit ID)
CREATE TABLE users (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    email VARCHAR(255) UNIQUE NOT NULL,
    name VARCHAR(100) NOT NULL,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Seed migration must insert with explicit id = DEFAULT_USER_ID from .env
-- INSERT INTO users (id, email, name) VALUES ('00000000-0000-0000-0000-000000000001', 'user@local', 'User');

-- categories (default + custom, hierarchical)
CREATE TABLE categories (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES users(id),
    name VARCHAR(100) NOT NULL,
    parent_category_id UUID REFERENCES categories(id),
    is_default BOOLEAN DEFAULT FALSE,
    is_custom BOOLEAN DEFAULT FALSE,
    deleted_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW(),
    UNIQUE (user_id, name, parent_category_id)
);

-- transactions (core table)
CREATE TABLE transactions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES users(id),
    amount DECIMAL(19,4) NOT NULL CHECK (amount > 0),
    type VARCHAR(10) NOT NULL CHECK (type IN ('income','expense')),
    category_id UUID NOT NULL REFERENCES categories(id),
    description VARCHAR(500),
    date DATE NOT NULL,
    payment_method VARCHAR(50),
    notes TEXT,
    is_recurring BOOLEAN DEFAULT FALSE,
    recurring_frequency VARCHAR(20),
    recurring_parent_id UUID REFERENCES transactions(id),
    deleted_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- budgets (per-category monthly limits)
CREATE TABLE budgets (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES users(id),
    category_id UUID NOT NULL REFERENCES categories(id),
    monthly_limit DECIMAL(19,4) NOT NULL CHECK (monthly_limit >= 0),
    month SMALLINT NOT NULL CHECK (month BETWEEN 1 AND 12),
    year SMALLINT NOT NULL CHECK (year BETWEEN 2000 AND 2100),
    deleted_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW(),
    UNIQUE (user_id, category_id, month, year)
);

-- receipts (local file metadata)
CREATE TABLE receipts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES users(id),
    transaction_id UUID NOT NULL REFERENCES transactions(id),
    file_path VARCHAR(500) NOT NULL,
    original_filename VARCHAR(255),
    mime_type VARCHAR(100),
    file_size BIGINT,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- ai_insight_cache (per-day per-query-type cache)
CREATE TABLE ai_insight_cache (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES users(id),
    query_type VARCHAR(50) NOT NULL,
    query_hash VARCHAR(64) NOT NULL,
    response_text TEXT NOT NULL,
    data_snapshot JSONB NOT NULL,
    expires_at TIMESTAMPTZ NOT NULL,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    UNIQUE (user_id, query_type, query_hash)
);

-- indexes
CREATE INDEX idx_transactions_user_date ON transactions(user_id, date DESC);
CREATE INDEX idx_transactions_user_category ON transactions(user_id, category_id);
CREATE INDEX idx_transactions_user_recurring ON transactions(user_id, is_recurring) WHERE is_recurring;
CREATE INDEX idx_budgets_user_month_year ON budgets(user_id, month, year);
CREATE INDEX idx_ai_insight_cache_expires ON ai_insight_cache(expires_at);
```

### 1.2 Seeded Default Categories

10 top-level categories, all `is_default=true`: **Food, Transport, Shopping, Entertainment, Bills, Education, Health, Travel, Subscriptions, Personal, Other**.

Users can create custom top-level categories and subcategories under any parent.

### 1.3 Key Design Decisions

| Decision | Choice | Rationale |
|----------|--------|-----------|
| Recurring transactions | Materialized rows (Option A) | Simple queries; background job generates future instances with `recurring_parent_id` |
| Auth scaffolding | `user_id` on every table, constant resolver (Option A) | One function swap for real auth later |
| Money storage | `DECIMAL(19,4)` + Python `decimal.Decimal` | 4dp buffer for percentage math; serialize as strings in JSON |
| Category deletion | Soft-delete + budget cascade; no auto-restore | Past reports intact; budgets require deliberate restore |
| Recurring template vs instance | Template: `recurring_parent_id IS NULL AND recurring_frequency IS NOT NULL`; Instance: `recurring_parent_id IS NOT NULL` | Single source of truth; no extra boolean column |
| Default-category protection | Block deletion of seeded `is_default=true` categories; max subcategory depth = 2 (top-level + one child) | Prevents data loss and unbounded hierarchy |

---

## 2. Monorepo Folder Structure

```
flux-ai/
├── docker-compose.yml
├── .env.example
├── README.md
├── .gitignore
├── backend/
│   ├── pyproject.toml
│   ├── alembic/
│   │   ├── env.py
│   │   ├── script.py.mako
│   │   └── versions/
│   ├── app/
│   │   ├── __init__.py
│   │   ├── main.py
│   │   ├── config.py
│   │   ├── database.py
│   │   ├── models/
│   │   │   ├── __init__.py
│   │   │   ├── user.py
│   │   │   ├── category.py
│   │   │   ├── transaction.py
│   │   │   ├── budget.py
│   │   │   ├── receipt.py
│   │   │   └── ai_cache.py
│   │   ├── schemas/
│   │   │   ├── __init__.py
│   │   │   ├── category.py
│   │   │   ├── transaction.py
│   │   │   ├── budget.py
│   │   │   ├── receipt.py
│   │   │   └── ai.py
│   │   ├── api/
│   │   │   ├── __init__.py
│   │   │   ├── deps.py
│   │   │   ├── categories.py
│   │   │   ├── transactions.py
│   │   │   ├── budgets.py
│   │   │   ├── dashboard.py
│   │   │   ├── receipts.py
│   │   │   ├── ai.py
│   │   │   └── import_export.py
│   │   ├── services/
│   │   │   ├── __init__.py
│   │   │   ├── aggregation.py
│   │   │   ├── recurring.py
│   │   │   ├── csv_import.py
│   │   │   ├── csv_export.py
│   │   │   ├── ai_client.py
│   │   │   └── categories.py
│   │   ├── tasks/
│   │   │   ├── __init__.py
│   │   │   └── recurring_generator.py
│   │   └── utils/
│   │       ├── __init__.py
│   │       └── decimal_helpers.py
│   ├── uploads/
│   │   └── receipts/
│   └── tests/
│       ├── conftest.py
│       ├── test_aggregation.py
│       ├── test_budget_calc.py
│       ├── test_recurring.py
│       ├── test_ai_cache.py
│       ├── test_csv.py
│       └── test_categories.py
└── frontend/
    ├── package.json
    ├── tsconfig.json
    ├── vite.config.ts
    ├── tailwind.config.js
    ├── postcss.config.js
    ├── index.html
    ├── public/
    └── src/
        ├── main.tsx
        ├── App.tsx
        ├── styles/
        │   └── globals.css
        ├── components/
        │   ├── ui/
        │   ├── layout/
        │   ├── charts/
        │   ├── transactions/
        │   ├── budgets/
        │   ├── dashboard/
        │   └── ai/
        ├── pages/
        │   ├── Dashboard.tsx
        │   ├── Transactions.tsx
        │   ├── Budgets.tsx
        │   ├── AskFlux.tsx
        │   └── Settings.tsx
        ├── hooks/
        │   ├── useTheme.ts
        │   ├── useTransactions.ts
        │   ├── useBudgets.ts
        │   └── useAI.ts
        ├── services/
        │   ├── api.ts
        │   └── storage.ts
        ├── store/
        │   └── useAppStore.ts
        ├── types/
        │   └── index.ts
        └── utils/
            ├── format.ts
            └── chartColors.ts
```

---

## 3. API Routes (v1)

All routes prefixed `/api/v1`. V1 auth = `get_current_user()` in `deps.py` returns seeded `user_id` constant.

### 3.1 Categories

| Method | Path | Description |
|--------|------|-------------|
| GET | `/categories` | List all (`?include_deleted=false` default) |
| POST | `/categories` | Create custom category/subcategory |
| PATCH | `/categories/{id}` | Update name, parent |
| DELETE | `/categories/{id}` | Soft-delete; cascades budget soft-delete |
| POST | `/categories/{id}/restore` | Restore category; **does NOT cascade to budgets** — budgets stay soft-deleted, restore individually via `PATCH /budgets/{id}` |

### 3.2 Transactions

| Method | Path | Description |
|--------|------|-------------|
| GET | `/transactions` | List with query: `date_from`, `date_to`, `category_id`, `type`, `amount_min`, `amount_max`, `payment_method`, `is_recurring`, `recurring_only` (templates only), `sort` (`date|amount|category`), `page`, `page_size` |
| GET | `/transactions/recurring-series` | List all recurring templates (where `recurring_parent_id IS NULL AND recurring_frequency IS NOT NULL`) |
| POST | `/transactions` | Create single transaction |
| GET | `/transactions/{id}` | Get one |
| PATCH | `/transactions/{id}?scope=this\|future` | Update; `scope=future` fans to all future generated occurrences of the series |
| DELETE | `/transactions/{id}?scope=this\|future` | Soft-delete; `scope=future` cancels the series |
| POST | `/transactions/{id}/restore` | Undo soft-delete (single row) |
| GET | `/transactions/trash` | List soft-deleted (for trash view) |

### 3.3 Budgets

| Method | Path | Description |
|--------|------|-------------|
| GET | `/budgets?month={m}&year={y}` | List with progress (spent/limit, status) |
| POST | `/budgets` | Create/update (upsert on unique constraint) |
| PATCH | `/budgets/{id}` | Update limit (also restores if soft-deleted) |
| DELETE | `/budgets/{id}` | Soft-delete |

### 3.4 Dashboard

| Method | Path | Description |
|--------|------|-------------|
| GET | `/dashboard/summary?month={m}&year={y}` | Balance, income, expenses, savings, savings_rate |
| GET | `/dashboard/spending-by-category?month={m}&year={y}` | Aggregated for chart |
| GET | `/dashboard/spending-trend?months={n}` | Monthly totals for line chart |
| GET | `/dashboard/budget-progress?month={m}&year={y}` | All budgets with status |
| GET | `/dashboard/recent-transactions?limit={n}` | Latest N transactions |

### 3.5 AI / Ask Flux

| Method | Path | Description |
|--------|------|-------------|
| POST | `/ai/ask` | Body: `{ "question": "...", "context_month":8, "context_year":2026 }` → computed aggregates → Claude → natural answer |
| GET | `/ai/insights?month={m}&year={y}` | Insight cards: spending, budget warning, positive |

### 3.6 Receipts

| Method | Path | Description |
|--------|------|-------------|
| POST | `/receipts` | Multipart upload → save to `RECEIPTS_DIR`, create `receipts` row, link to transaction |
| GET | `/receipts/{id}` | Serve file (inline) |
| DELETE | `/receipts/{id}` | Delete file + row |

### 3.7 Import / Export

| Method | Path | Description |
|--------|------|-------------|
| GET | `/export/csv?date_from={}&date_to={}` | Stream CSV of filtered transactions |
| POST | `/import/csv/preview` | Parse file, return proposed column mapping + row count + parse errors, **no DB writes** |
| POST | `/import/csv/confirm` | Takes preview reference (token or parsed rows) and inserts |

---

## 4. Core Features (Build Order)

1. **Transactions** — CRUD, soft-delete/trash/undo, search, filter, sort
2. **Categories** — Default set + custom/subcategories
3. **Recurring Transactions** — Mark recurring, background job generates future instances
4. **Budgets** — Per-category monthly limits, progress bars, status (on track / warning / over)
5. **Dashboard** — Summary stats, spending by category (chart), trend line, budget progress, recent transactions
6. **CSV Export/Import** — Preview-before-commit import flow
7. **Receipt Attachments** — Local file storage
8. **AI: Ask Flux** — Chat box; backend computes → Claude phrases answer
9. **AI: Insight Cards** — Daily-cached insights on dashboard

---

## 5. AI Architecture

### 5.1 Ask Flux Flow
```
User question → Backend identifies intent → Runs pre-built aggregation function(s) → 
Passes computed numbers (never raw transactions) to Claude via tool use → 
Claude returns natural-language answer → Cache by (query_type, query_hash, day) → Return
```

### 5.2 Insight Cards
Same pattern: scheduled job computes aggregates → calls Claude for phrasing → stores in `ai_insight_cache` → dashboard reads cache.

### 5.3 Pre-built Aggregation Functions (in `services/aggregation.py`)
- `get_monthly_summary(user_id, month, year)` → totals, savings rate
- `get_spending_by_category(user_id, month, year)` → category breakdown
- `get_spending_trend(user_id, months)` → monthly series
- `get_budget_progress(user_id, month, year)` → budget statuses
- `compare_months(user_id, month1, year1, month2, year2)` → delta analysis

Claude **never** does arithmetic. It only receives computed `Decimal` values and chooses words.

---

## 6. Frontend Design System

- **Theme:** Dark/light toggle, CSS variables, Tailwind `dark:` variant
- **Glassmorphism:** Subtle backdrop-blur cards, semi-transparent backgrounds
- **Motion:** Framer Motion for card entrances, number counting, list reordering
- **Charts:** Recharts (bar, line, pie) — no Three.js/3D in V1
- **Colors:** Brand-neutral placeholder palette from `dataviz` skill (`references/palette.md`), swappable
- **Currency:** INR (₹) formatted via `utils/format.ts` — amounts as strings from API

---

## 7. Local Development

### 7.1 docker-compose.yml
```yaml
services:
  postgres:
    image: postgres:16
    environment:
      POSTGRES_DB: flux_expense
      POSTGRES_USER: flux
      POSTGRES_PASSWORD: flux
    ports:
      - "5432:5432"
    volumes:
      - postgres_data:/var/lib/postgresql/data
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U flux -d flux_expense"]
      interval: 5s
      timeout: 3s
      retries: 5

  # optional: pgadmin
  # pgadmin:
  #   image: dpage/pgadmin4
  #   environment:
  #     PGADMIN_DEFAULT_EMAIL: admin@local
  #     PGADMIN_DEFAULT_PASSWORD: admin
  #   ports:
  #     - "5050:80"

volumes:
  postgres_data:
```

### 7.2 .env.example
```bash
DATABASE_URL=postgresql+asyncpg://flux:flux@localhost:5432/flux_expense
ANTHROPIC_API_KEY=sk-ant-...
RECEIPTS_DIR=./uploads/receipts
# V1 constant user ID (seeded by migration)
DEFAULT_USER_ID=00000000-0000-0000-0000-000000000001
```

### 7.3 Commands
```bash
# Start DB
docker compose up -d

# Backend
cd backend
uv sync  # or poetry install
uv run alembic upgrade head
uv run uvicorn app.main:app --reload

# Frontend
cd frontend
npm install
npm run dev
```

---

## 8. Testing Strategy

| Layer | Tool | Focus |
|-------|------|-------|
| Backend unit | pytest | `test_aggregation.py`, `test_budget_calc.py`, `test_recurring.py`, `test_categories.py`, `test_ai_cache.py`, `test_csv.py` |
| Backend integration | pytest + testcontainers | API endpoint contracts, DB migrations |
| Frontend unit | Vitest + React Testing Library | Hooks, utils, formatters |
| Frontend E2E | Playwright | Critical user flows (add transaction, set budget, ask flux) |

**Critical:** All math functions in `services/aggregation.py` must have 100% coverage. Budget calculations, recurring generation, and AI cache invalidation are the highest-risk areas.

---

## 9. Out of Scope (V2+)

- Multi-user accounts / authentication
- Bank/broker integrations (Plaid, etc.)
- Investment tracking
- Forecasting / projections
- Multi-currency
- Cloud receipt storage
- Advanced CSV auto-detection (bank format parsing)

---

## 9.1 Explicit Service-Layer Rules (Not in DB Constraints)

These are enforced in `services/categories.py` and `services/recurring.py` rather than DDL:

- **Default-category protection:** `DELETE /categories/{id}` returns 400 if `is_default=true` on the target row.
- **Subcategory depth limit:** Creating a category with `parent_category_id` whose parent is not null (depth ≥ 2) returns 400. Max hierarchy = top-level + one child level.
- **Recurring template definition:** Used by `scope=future` and `recurring_only`:
  - Template = `recurring_parent_id IS NULL AND recurring_frequency IS NOT NULL`
  - Instance = `recurring_parent_id IS NOT NULL`
  - The `is_recurring` boolean is derived (convenience index only), not authoritative.

---

## 10. Approval Log

- [x] Schema decisions (recurring, auth, money, category delete) — 2026-08-16
- [x] Folder structure — 2026-08-16
- [x] API routes — 2026-08-16
- [ ] Full spec review — **PENDING USER REVIEW**

---

*Spec written to `docs/superpowers/specs/2026-08-16-flux-expense-v1-design.md`. Please review and confirm before I invoke `writing-plans` to create the implementation plan.*