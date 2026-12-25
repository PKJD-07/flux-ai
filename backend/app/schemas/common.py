import uuid
from typing import Annotated

from pydantic import AfterValidator


def _check_uuid(value: str) -> str:
    # Raising ValueError here makes FastAPI answer 422
    return str(uuid.UUID(value))


# Use this for every id sent by the client
UUIDStr = Annotated[str, AfterValidator(_check_uuid)]
