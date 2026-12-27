"""Error reports to Sentry, holding nothing a person typed or owns.

A report is rebuilt from a short list of safe parts. Everything else is left out:
error messages, request bodies, addresses with search words, cookies, the user,
variables and logs. So no filter has to recognise an amount or an email.
"""
import os

import sentry_sdk

from app.config import Settings

KEEP = ("event_id", "timestamp", "platform", "level", "release", "environment")
TAGS = ("route", "request_id")
FRAME = ("filename", "module", "function", "lineno", "in_app")
REMOVED = "(message removed)"  # messages can quote what was entered


def _frame(frame: dict) -> dict:
    return {key: frame[key] for key in FRAME if key in frame}


def _error(value: dict) -> dict:
    frames = (value.get("stacktrace") or {}).get("frames") or []
    return {
        "type": value.get("type"),
        "module": value.get("module"),
        "value": REMOVED,
        "stacktrace": {"frames": [_frame(f) for f in frames]},
    }


def scrub(event: dict, hint=None) -> dict | None:
    values = (event.get("exception") or {}).get("values")
    if not values:  # only errors are sent, never free text
        return None
    clean = {key: event[key] for key in KEEP if key in event}
    clean["tags"] = {k: v for k, v in (event.get("tags") or {}).items() if k in TAGS}
    clean["exception"] = {"values": [_error(v) for v in values]}
    return clean


def start_error_tracking(settings: Settings, **options):
    if not settings.sentry_dsn:
        return
    sentry_sdk.init(
        dsn=settings.sentry_dsn,
        environment=settings.app_env,
        release=os.getenv("RENDER_GIT_COMMIT"),  # set by Render
        server_name="",
        before_send=scrub,
        # Nothing is collected on its own. Errors are sent where the app catches them
        default_integrations=False,
        auto_enabling_integrations=False,
        auto_session_tracking=False,
        send_client_reports=False,
        max_breadcrumbs=0,
        **options,
    )


def report(error: BaseException, route: str = "", request_id: str = ""):
    """Does nothing when error tracking is not set up."""
    with sentry_sdk.new_scope() as scope:
        scope.set_tag("route", route)
        scope.set_tag("request_id", request_id)
        sentry_sdk.capture_exception(error)
