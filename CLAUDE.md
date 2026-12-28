# CLAUDE.md

## Project

- Flux AI: a personal finance web app for users in India. Anyone can sign up. Currency is INR only.
- Backend: FastAPI, async SQLAlchemy 2, PostgreSQL, Alembic. Frontend: React 18, TypeScript, Vite, Tailwind 3, react-router-dom 6, Zustand.
- `design-reference/` holds the approved visual design (exported from Figma Make, where the app was called FinPilot). It is read-only reference. Never import from it, never edit it, never ship it. It is listed in `.gitignore`.

## Rules

- Never run `git commit`, `git push` or any command that changes git history. I commit manually.
- Money is `Decimal` in Python and a string in JSON. Never use float for money in the backend.
- Every database query on user data filters by `user_id`. Any id sent by the client (category, account, goal, transaction) must be checked to belong to that user.
- Never show made-up numbers in the signed-in app. If there is no data, show an empty state.
- Every schema change gets a new Alembic migration. Never edit a migration that already exists.
- "Today" is the date in Asia/Kolkata, not the server's date.
- Don't add a dependency without telling me why.
- Never put secrets in code or in committed files.
- When you finish a task, run only the backend tests for the files you changed, plus `npx tsc --noEmit` and `npm run build`, and report the real results. The full backend suite runs on GitHub for every pull request. Say clearly which tests you did not run. If something fails or was skipped, say so.
- Never use Docker: don't run docker commands, don't suggest it, don't add Docker files. The database is Neon, reached through DATABASE_URL and TEST_DATABASE_URL in backend/.env.
