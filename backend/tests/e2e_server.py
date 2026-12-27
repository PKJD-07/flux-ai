"""The app plus a test sign-in and a fake AI, for the browser tests only.

None of this is part of the live site: Render runs app.main, which never imports
the tests. Run from the backend folder:  python -m tests.e2e_server
"""
import os
import subprocess
import sys
import uuid

PORT = 8100
# Where the browser tests serve the website
ORIGIN = "http://localhost:4173"
# No figures in it, so the app's check on AI answers accepts it
FAKE_ANSWER = "This is the pretend AI used by the browser tests."


def refuse(reason: str):
    sys.exit(f"Refusing to start the test server: {reason}")


def use_test_settings():
    # Read from the real environment only, so a line in .env cannot switch this on
    if os.environ.get("APP_ENV") != "development":
        refuse("APP_ENV must be set to development.")
    if os.environ.get("RENDER"):
        refuse("this is a live server.")

    from tests.guard import checked_test_url

    try:
        url = checked_test_url()
    except ValueError as error:
        refuse(str(error))
    os.environ.update(
        DATABASE_URL=url,
        JWT_SECRET="browser-tests-only-secret-that-is-long-enough",
        GOOGLE_CLIENT_ID="test-client.apps.googleusercontent.com",
        FRONTEND_ORIGINS=ORIGIN,
        SENTRY_DSN="",
        # Looks set up, but complete() is replaced below, so nothing is ever sent
        AI_PROVIDER="groq",
        AI_API_KEY="not-a-real-key",
        AI_BASE_URL="",
        AI_MODEL="",
        AI_APP_DAILY_LIMIT="10000",
    )


def build_app():
    use_test_settings()

    from fastapi import Depends, Response

    from app.api.deps import get_db
    from app.main import app
    from app.services import ask_flux, insights
    from app.services.auth import SESSION_COOKIE, create_session_token, sign_in

    async def fake_ai(messages, before_retry=None):
        return FAKE_ANSWER

    ask_flux.complete = insights.complete = fake_ai

    @app.get("/api/v1/test/sign-in")
    async def test_sign_in(response: Response, db=Depends(get_db, scope="function")):
        """A new, empty user each time, so tests do not see each other's records."""
        claims = {"sub": f"e2e-{uuid.uuid4().hex}", "email": "e2e@example.com", "name": "Test User"}
        user = await sign_in(db, claims, confirm_adult=True)
        response.set_cookie(SESSION_COOKIE, create_session_token(user), httponly=True, samesite="lax")
        return {"id": user.id}

    return app


def main():
    app = build_app()  # first, so nothing runs if it must refuse
    subprocess.run([sys.executable, "-m", "alembic", "upgrade", "head"], check=True)

    import uvicorn

    uvicorn.run(app, host="127.0.0.1", port=PORT, log_level="warning")


if __name__ == "__main__":
    main()
