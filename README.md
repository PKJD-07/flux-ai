# Flux AI

A personal finance web app for people in India. Record what you earn and spend in rupees, set
budgets and goals, and ask questions about your own figures. The app does the maths and the AI
explains it. Amounts and percentages in AI answers are checked against your data, but an AI answer
can still be wrong.

There is a read-only demo at `/demo` that needs no account.

| Overview | Ask Flux |
|---|---|
| ![Overview](docs/screenshots/overview.png) | ![Ask Flux](docs/screenshots/ask-flux.png) |

| Budgets | Goals |
|---|---|
| ![Budgets](docs/screenshots/budgets.png) | ![Goals](docs/screenshots/goals.png) |

The screenshots show sample data.

## What it does

- **Money in and out:** transactions with categories and subcategories, search and filters,
  repeating payments (weekly, monthly, quarterly, yearly), a trash you can restore from
- **Planning:** monthly budgets, savings goals, bank and cash accounts with transfers
- **Pages:** overview, income, expenses, cash flow, savings, and short money lessons
- **Ask Flux:** questions about your figures, with plain answers written by the app when there is
  no AI key or the AI is unavailable
- **Your data:** import a CSV file (it needs date, amount and type columns), CSV export, download everything, delete your account
- Sign in with Google. You must be 18 or older

## Run it on your computer

You need Python 3.14 (3.11 or newer works), Node.js 20 or newer, and a free
[Neon](https://neon.tech) database. The commands are for Windows Command Prompt.

**1. Database.** In a Neon project, create two databases: `flux_dev` and `flux_test`. Copy each
connection string from **Connect**.

**2. Backend.**

```bat
cd backend
python -m venv venv
venv\Scripts\activate
pip install -r requirements.txt
pip install -e ".[test]" -c requirements.txt
copy ..\.env.example .env
```

Fill in `.env` (see below), then:

```bat
alembic upgrade head
uvicorn app.main:app --reload --port 8000
```

**3. Frontend**, in a second window:

```bat
cd frontend
npm install
npm run dev
```

Open http://localhost:5173.

**4. Sign-in.** In Google Cloud Console, create an OAuth client ID (type: Web application) with
`http://localhost:5173` under **Authorized JavaScript origins**. Put the ID in `backend\.env` as
`GOOGLE_CLIENT_ID` and in `frontend\.env.local` as `VITE_GOOGLE_CLIENT_ID`.

Without Google, run `python -m app.demo` in `backend` and follow what it prints.

## Environment variables

### Backend (`backend/.env`)

| Name | Needed | What it is |
|---|---|---|
| `DATABASE_URL` | yes | The app's database, as Neon shows it |
| `TEST_DATABASE_URL` | for tests | A database the tests may wipe. Its name must contain `test` |
| `APP_ENV` | locally | `development` on your computer. Anything else, or missing, means production |
| `JWT_SECRET` | yes | Signs the session cookie. At least 32 random characters |
| `GOOGLE_CLIENT_ID` | yes | The OAuth client ID, not the client secret |
| `FRONTEND_ORIGINS` | yes | The website's address. Comma-separated if more than one |
| `AI_PROVIDER` | no | `groq` (default) or `gemini` |
| `AI_API_KEY` | no | Without it the app writes the answers itself |
| `AI_BASE_URL`, `AI_MODEL` | no | Blank means the provider's default |
| `AI_GEMINI_PAID` | no | `true` only for a billed Gemini key. Otherwise only demo data is sent to Gemini |
| `AI_USER_DAILY_LIMIT`, `AI_USER_DAILY_INSIGHTS_LIMIT`, `AI_APP_DAILY_LIMIT` | no | AI calls a day (20, 5, 150) |
| `JWT_EXPIRATION_MINUTES` | no | Session length (10080, which is 7 days) |
| `SENTRY_DSN` | no | Where error reports go. Blank sends nothing |
| `RECEIPTS_ENABLED`, `RECEIPTS_DIR` | no | Off: there is no upload screen yet |

In production the server refuses to start with a missing, short or default `JWT_SECRET`, without
`GOOGLE_CLIENT_ID`, or if `FRONTEND_ORIGINS` is not an `https://` address.

### Frontend (`frontend/.env.local`, or the host's settings)

| Name | What it is |
|---|---|
| `VITE_API_BASE` | `/api/v1`, already set in `frontend/.env` |
| `VITE_GOOGLE_CLIENT_ID` | The same client ID as the backend |
| `VITE_SITE_URL` | The live address, so shared links show a picture |
| `VITE_SENTRY_DSN` | Where browser error reports go. Blank sends nothing |

These are built into the website, so never put a secret in one.

## Tests

Backend tests **wipe** the database in `TEST_DATABASE_URL`.

```bat
cd backend
python -m pytest -q
```

```bat
cd frontend
npx tsc --noEmit
npx vitest run
npm run build
npm run e2e
```

`npm run e2e` runs the browser tests in your installed Google Chrome. It starts its own backend
on the test database, with a test-only sign-in and a fake AI, so don't run it at the same time as
`pytest`. GitHub runs all of these on every pull request, on a temporary database.

## How it is built

```
Browser ──► Vercel (the website) ──/api/*──► Render (FastAPI) ──► Neon (PostgreSQL)
                                                   └──► Groq or Gemini
```

The browser only ever talks to one address, so the session cookie is a normal first-party cookie.

- **Frontend:** React 18, TypeScript, Vite, Tailwind, React Router, Zustand, Recharts. `/` is a
  separate landing page (`index.html`); every other page is the app (`app.html`)
- **Backend:** FastAPI, async SQLAlchemy 2, Alembic, Pydantic, APScheduler for repeating payments
- **Money:** `Decimal` in Python, `NUMERIC` in the database, strings in JSON. Never floats
- **Privacy between users:** every query is filtered by the signed-in user, and every ID sent by
  the browser is checked to belong to them
- **Dates:** "today" is the date in India (Asia/Kolkata)
- **Sessions:** an `HttpOnly` cookie; signing out makes older copies useless. Changes are accepted
  only from the website's own address

```
backend/
  app/api/         routes            app/services/   the logic
  app/models/      tables            app/schemas/    request and response shapes
  alembic/         migrations        tests/          tests, and the browser-test server
frontend/
  src/pages/       screens           src/components/ parts of screens
  src/services/    API calls         src/demo/       the saved data behind /demo
  e2e/             browser tests
scripts/           database backup and restore
render.yaml        the backend's hosting settings
```

## API

Everything is under `/api/v1`. Only `/health` and `/auth/google` work signed out.
While running locally, the full list with shapes is at http://localhost:8000/docs.

| Area | Routes |
|---|---|
| Sign-in | `POST /auth/google`, `GET /auth/me`, `POST /auth/sign-out` |
| Transactions | `GET`, `POST /transactions`; `GET`, `PATCH`, `DELETE /transactions/{id}`; `POST /transactions/{id}/restore`, `/pause`, `/resume`; `DELETE /transactions/{id}/permanent`; `GET /transactions/trash`, `/transactions/recurring-series`; `POST /transactions/recurring/top-up` |
| Categories | `GET`, `POST /categories`; `PATCH`, `DELETE /categories/{id}`; `POST /categories/{id}/restore` |
| Budgets | `GET`, `POST /budgets`; `GET`, `PATCH`, `DELETE /budgets/{id}`; `POST /budgets/{id}/restore`, `/budgets/copy-previous` |
| Pages | `GET /dashboard/overview`, `/income`, `/expenses`, `/cash-flow`, `/summary`, `/spending-by-category`, `/spending-by-top-category`, `/spending-trend`, `/compare`, `/budget-progress` |
| Accounts | `GET`, `POST /accounts`; `PATCH`, `DELETE /accounts/{id}`; `GET`, `POST /transfers`; `DELETE /transfers/{id}` |
| Goals | `GET`, `POST /goals`; `PATCH`, `DELETE /goals/{id}`; `GET`, `POST /goals/{id}/contributions` |
| AI | `POST /ai/ask`, `GET /ai/insights`, `GET /ai/suggestions` |
| CSV | `GET /import-export/export/csv`; `POST /import-export/import/csv/preview`, `/check`, `/confirm` |
| Your data | `GET /account/export`, `DELETE /account` |
| Lessons | `GET`, `POST /learn/done` |

## Putting it online

See [docs/DEPLOY.md](docs/DEPLOY.md): Vercel, Render and Neon, all on free plans, plus backups and
error reports.

## License

MIT. See [LICENSE](LICENSE).
