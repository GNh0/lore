from datetime import datetime
import logging

from sqlalchemy import Row, text
from sqlalchemy.exc import SQLAlchemyError

from lensdock.core.config import get_settings
from lensdock.core.db import meter_engine, utcnow

logger = logging.getLogger(__name__)


def record_usage(client_code: str, job_no: str, model_code: str, units: int) -> None:
    if not get_settings().meter_enabled:
        return
    try:
        with meter_engine.begin() as conn:
            conn.execute(
                text(
                    "INSERT INTO usage_ledger (client_code, job_no, model_code, units, occurred_at) "
                    "VALUES (:client_code, :job_no, :model_code, :units, :occurred_at)"
                ),
                {
                    "client_code": client_code,
                    "job_no": job_no,
                    "model_code": model_code,
                    "units": units,
                    "occurred_at": utcnow(),
                },
            )
    except SQLAlchemyError:
        logger.exception("usage record failed")


def fetch_monthly_usage(start: datetime, end: datetime) -> list[Row]:
    with meter_engine.connect() as conn:
        result = conn.execute(
            text(
                "SELECT client_code, model_code, COUNT(*) AS jobs, SUM(units) AS units "
                "FROM usage_ledger "
                "WHERE occurred_at >= :start AND occurred_at < :end "
                "GROUP BY client_code, model_code "
                "ORDER BY client_code, model_code"
            ),
            {"start": start, "end": end},
        )
        return list(result.fetchall())
