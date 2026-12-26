# flux-ai

Flux AI is an AI-powered personal finance platform that helps users understand, manage, and improve their financial life through transaction tracking, budgeting, analytics, financial reports, and an intelligent financial assistant.

## Features

### Core Features
- **Transaction Management**: Track income and expenses with categories, payment methods, notes, and recurring transactions
- **Budget Management**: Create and monitor budgets with progress tracking, alerts, and visual indicators
- **Dashboard & Analytics**: Real-time financial overview with charts, spending trends, and category breakdowns
- **Reports**: Generate detailed financial reports with filtering and export capabilities
- **Settings**: Manage recurring transactions, import/export data via CSV, and hierarchical category management

### AI-Powered Features
- **Ask Flux**: Intelligent financial assistant for natural language queries about your finances
- **Smart Categorization**: AI-assisted transaction categorization
- **Financial Insights**: Personalized spending analysis and recommendations

## Tech Stack

### Frontend
- **React 18** with TypeScript
- **Vite** for fast development and building
- **Tailwind CSS** for styling
- **Framer Motion** for animations
- **React Router** for navigation
- **Recharts** for data visualization
- **Zustand** for state management
- **Lucide React** for icons
- **Axios** for API communication
- **date-fns** for date handling

### Backend
- **FastAPI** (Python 3.12+)
- **SQLAlchemy 2.0** with async support
- **PostgreSQL** (via asyncpg)
- **Alembic** for database migrations
- **Pydantic v2** for data validation
- **APScheduler** for recurring transaction processing
- **Anthropic SDK** for AI features

## Project Structure

```
flux-ai/
├── backend/                 # FastAPI backend
│   ├── app/
│   │   ├── api/            # API routes
│   │   ├── core/           # Core configuration
│   │   ├── db/             # Database models & session
│   │   ├── models/         # SQLAlchemy models
│   │   ├── schemas/        # Pydantic schemas
│   │   ├── services/       # Business logic
│   │   └── main.py         # App entry point
│   ├── alembic/            # Database migrations
│   ├── tests/              # Backend tests
│   └── pyproject.toml      # Python dependencies
├── frontend/                # React frontend
│   ├── src/
│   │   ├── components/     # Reusable UI components
│   │   ├── pages/          # Page components
│   │   ├── services/       # API services
│   │   ├── store/          # Zustand stores
│   │   ├── types/          # TypeScript types
│   │   ├── utils/          # Utility functions
│   │   ├── App.tsx         # Main app component
│   │   └── main.tsx        # Entry point
│   ├── package.json        # Frontend dependencies
│   ├── vite.config.ts      # Vite configuration
│   ├── tailwind.config.js  # Tailwind configuration
│   └── tsconfig.json       # TypeScript configuration
└── README.md               # This file
```

## Getting Started

### Prerequisites
- Node.js 18+
- Python 3.12+
- A free [Neon](https://neon.tech) account (online PostgreSQL)
- pnpm (recommended) or npm

### Database Setup (Neon)

1. Create a project in the Neon console.
2. Create two databases in it: `flux_dev` for the app and `flux_test` for the tests.
3. Open **Connect** and copy the connection string of each database, exactly as shown.
4. Put them in `backend/.env` as `DATABASE_URL` and `TEST_DATABASE_URL` (see below).

Neon sleeps after 5 idle minutes, so the first request after a break takes a little longer.

### Backend Setup

```bash
cd backend

# Create virtual environment
python -m venv venv
source venv/bin/activate  # On Windows: venv\Scripts\activate

# Install dependencies
pip install -e ".[test]"

# Set up environment variables
cp ../.env.example .env
# Edit .env with your Neon connection strings and API keys

# Run database migrations
alembic upgrade head

# Start development server
uvicorn app.main:app --reload --port 8000
```

### Frontend Setup

```bash
cd frontend

# Install dependencies
npm install

# Start development server
npm run dev
```

## Environment Variables

Create a `.env` file in the backend directory:

```env
# Database (paste the Neon connection strings as they are)
DATABASE_URL=postgresql://USER:PASSWORD@HOST/flux_dev?sslmode=require&channel_binding=require
TEST_DATABASE_URL=postgresql://USER:PASSWORD@HOST/flux_test?sslmode=require&channel_binding=require

# AI
GROQ_API_KEY=your-groq-api-key

# Sign-in (see .env.example for the rest)
APP_ENV=development   # leave out in production
JWT_SECRET=at-least-32-random-characters
GOOGLE_CLIENT_ID=your-id.apps.googleusercontent.com
```

Create `frontend/.env.local` with `VITE_GOOGLE_CLIENT_ID=` set to the same client ID, and add
`http://localhost:5173` to the client's Authorized JavaScript origins in Google Cloud Console.
To try the app without Google, run `python -m app.demo` in `backend`.

The tests delete everything in `TEST_DATABASE_URL`, so its database name must contain `test`.

## API Documentation

Once the backend is running, visit:
- **Swagger UI**: http://localhost:8000/docs
- **ReDoc**: http://localhost:8000/redoc

## Key API Endpoints

### Transactions
- `GET /api/v1/transactions` - List transactions with filters
- `POST /api/v1/transactions` - Create transaction
- `GET /api/v1/transactions/{id}` - Get transaction
- `PATCH /api/v1/transactions/{id}` - Update transaction
- `DELETE /api/v1/transactions/{id}` - Delete transaction
- `GET /api/v1/transactions/recurring/series` - List recurring series
- `POST /api/v1/transactions/import/preview` - Preview CSV import
- `POST /api/v1/transactions/import/confirm` - Confirm CSV import
- `GET /api/v1/transactions/export` - Export transactions as CSV

### Categories
- `GET /api/v1/categories` - List categories (hierarchical)
- `POST /api/v1/categories` - Create category
- `PATCH /api/v1/categories/{id}` - Update category
- `DELETE /api/v1/categories/{id}` - Soft delete category
- `POST /api/v1/categories/{id}/restore` - Restore deleted category

### Budgets
- `GET /api/v1/budgets` - List budgets
- `POST /api/v1/budgets` - Create budget
- `GET /api/v1/budgets/progress` - Get budget progress
- `PATCH /api/v1/budgets/{id}` - Update budget
- `DELETE /api/v1/budgets/{id}` - Delete budget

### Reports
- `GET /api/v1/reports/summary` - Financial summary
- `GET /api/v1/reports/spending-by-category` - Spending by category
- `GET /api/v1/reports/monthly-trend` - Monthly spending trend
- `GET /api/v1/reports/income-vs-expense` - Income vs expense comparison

### AI Assistant
- `POST /api/v1/ask` - Ask Flux financial questions

## Development

### Running Tests

```bash
# Backend tests
cd backend
pytest

# Frontend tests
cd frontend
npm run test
```

### Type Checking

```bash
# Frontend
cd frontend
npx tsc --noEmit
```

### Building for Production

```bash
# Frontend
cd frontend
npm run build
```

### Database Migrations

```bash
# Create new migration
cd backend
alembic revision --autogenerate -m "description"

# Apply migrations
alembic upgrade head

# Rollback
alembic downgrade -1
```

## Data Model Highlights

### Money Handling
- All monetary values stored as `DECIMAL(19,4)` in PostgreSQL
- Python `decimal.Decimal` for precise calculations
- String serialization in JSON APIs to prevent floating-point errors

### Soft Delete Pattern
- Entities use `deleted_at TIMESTAMPTZ` column
- Soft-deleted records excluded from normal queries
- Restore capability for accidental deletions

### Recurring Transactions
- Template-based with materialized future instances
- `recurring_parent_id` links instances to template
- Configurable frequencies: daily, weekly, monthly, yearly

### Hierarchical Categories
- Self-referential `parent_category_id` 
- 11 seeded default categories
- Maximum depth of 2 levels
- Visual tree representation in UI

## Contributing

1. Fork the repository
2. Create a feature branch
3. Make your changes
4. Run tests and type checks
5. Submit a pull request

## License

MIT License - see LICENSE file for details