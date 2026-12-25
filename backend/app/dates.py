from datetime import date, datetime, timedelta, timezone

# India has no daylight saving, so a fixed offset is enough
IST = timezone(timedelta(hours=5, minutes=30))


def today_ist() -> date:
    return datetime.now(IST).date()
