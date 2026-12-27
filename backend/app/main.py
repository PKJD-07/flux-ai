from contextlib import asynccontextmanager
from fastapi import Depends, FastAPI, HTTPException
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from sqlalchemy.exc import IntegrityError
from app.api import account, auth, categories, transactions, budgets, dashboard, import_export, receipts, ai, wealth, learn
from app.api.deps import get_current_user
from app.config import check_production, get_settings
from app.errors import start_error_tracking
from app.security import install_security
from app.tasks.recurring_generator import scheduler, start_scheduler

settings = get_settings()
check_production(settings)
start_error_tracking(settings)


@asynccontextmanager
async def lifespan(app: FastAPI):
    start_scheduler()
    yield
    scheduler.shutdown()


app = FastAPI(
    title="Flux AI",
    version="1.0.0",
    lifespan=lifespan,
    # The API docs are for development only
    docs_url=None if settings.is_production else "/docs",
    redoc_url=None if settings.is_production else "/redoc",
    openapi_url=None if settings.is_production else "/openapi.json",
)
install_security(app)


@app.exception_handler(RequestValidationError)
async def validation_error(request, exc: RequestValidationError):
    # Without what was sent: a rejected value, such as an account number, is never repeated back
    detail = [{"loc": e["loc"], "msg": e["msg"], "type": e["type"]} for e in exc.errors()]
    return JSONResponse({"detail": detail}, status_code=422)


@app.exception_handler(IntegrityError)
async def duplicate_category(request, exc: IntegrityError):
    # Two saves at once can both pass the name check; the database stops the second
    if "uq_category_active_name" not in str(exc.orig):
        raise exc
    return JSONResponse(status_code=400, content={"detail": "A category with this name already exists here"})


def require_receipts():
    if not get_settings().receipts_enabled:
        raise HTTPException(status_code=404, detail="Not found")


# Sign-in is the only public API route. /auth/me and sign-out check the session themselves
app.include_router(auth.router, prefix="/api/v1")

signed_in = [Depends(get_current_user)]
for module in (account, categories, transactions, budgets, dashboard, import_export, ai, wealth, learn):
    app.include_router(module.router, prefix="/api/v1", dependencies=signed_in)
app.include_router(
    receipts.router, prefix="/api/v1", dependencies=[*signed_in, Depends(require_receipts)]
)


@app.get("/health")
@app.get("/api/v1/health")  # the website reaches it through the same address as the rest of the API
async def health():
    return {"status": "ok"}
