"""Origin check, security headers and safe error messages for every request."""
import logging
import uuid

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from app.config import get_settings
from app.errors import report

logger = logging.getLogger(__name__)

SAFE_METHODS = {"GET", "HEAD", "OPTIONS"}


def install_security(app: FastAPI):
    @app.middleware("http")
    async def protect(request: Request, call_next):
        settings = get_settings()
        request_id = uuid.uuid4().hex[:12]
        # The session is a cookie, so a change must come from our own pages
        if request.method not in SAFE_METHODS and request.headers.get("origin") not in settings.allowed_origins:
            response = JSONResponse({"detail": "This request did not come from the Flux AI website."}, 403)
        else:
            try:
                response = await call_next(request)
            except Exception as error:
                logger.exception("Request %s failed: %s %s", request_id, request.method, request.url.path)
                # The route as written in the code ("/budgets/{budget_id}"), not the address asked for
                route = getattr(request.scope.get("route"), "path", "")
                report(error, route=route, request_id=request_id)
                response = JSONResponse(
                    {"detail": f"Something went wrong. Please try again. (Reference: {request_id})",
                     "request_id": request_id},
                    500,
                )

        response.headers["X-Request-ID"] = request_id
        response.headers["X-Content-Type-Options"] = "nosniff"
        response.headers["X-Frame-Options"] = "DENY"
        response.headers["Referrer-Policy"] = "no-referrer"
        if request.url.path.startswith("/api/"):
            response.headers["Cache-Control"] = "no-store"
            response.headers["Content-Security-Policy"] = "default-src 'none'; frame-ancestors 'none'"
        if settings.is_production:
            response.headers["Strict-Transport-Security"] = "max-age=31536000; includeSubDomains"
        return response

    # Added last so it wraps everything, and error responses get CORS headers too
    app.add_middleware(
        CORSMiddleware,
        allow_origins=get_settings().allowed_origins,
        allow_credentials=True,
        allow_methods=["GET", "POST", "PATCH", "DELETE"],
        allow_headers=["Content-Type"],
    )
