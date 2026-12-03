import hashlib
import secrets

from fastapi import Depends, Header
from sqlalchemy import select
from sqlalchemy.orm import Session

from lensdock.admin.models import ClientApp
from lensdock.core.db import get_db
from lensdock.core.errors import ForbiddenError, UnauthorizedError


def hash_api_key(key: str) -> str:
    return hashlib.sha256(key.encode()).hexdigest()


def new_api_key() -> str:
    return "ld_" + secrets.token_urlsafe(24)


def require_client(
    x_api_key: str | None = Header(default=None, alias="X-Api-Key"),
    db: Session = Depends(get_db),
) -> ClientApp:
    if not x_api_key:
        raise UnauthorizedError("API 키가 필요합니다.")
    key_hash = hash_api_key(x_api_key)
    client = db.execute(
        select(ClientApp).where(ClientApp.api_key_hash == key_hash)
    ).scalar_one_or_none()
    if client is None:
        raise UnauthorizedError("유효하지 않은 API 키입니다.")
    if client.status != "A":
        raise ForbiddenError("사용이 중지된 고객입니다.")
    return client
