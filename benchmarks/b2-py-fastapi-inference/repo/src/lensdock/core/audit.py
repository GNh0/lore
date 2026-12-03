import logging

from sqlalchemy.exc import SQLAlchemyError

from lensdock.core.db import SessionLocal, utcnow
from lensdock.core.models import AuditLog

logger = logging.getLogger(__name__)


def write_audit(
    actor: str,
    action: str,
    target_type: str,
    target_id: str,
    detail: str | None = None,
) -> None:
    session = SessionLocal()
    try:
        trimmed = detail[:500] if detail else None
        session.add(
            AuditLog(
                actor=actor,
                action=action,
                target_type=target_type,
                target_id=target_id,
                detail=trimmed,
                created_at=utcnow(),
            )
        )
        session.commit()
    except SQLAlchemyError:
        logger.exception("audit write failed")
        session.rollback()
    finally:
        session.close()
