from datetime import datetime

from sqlalchemy import select

from lensdock.core.db import SessionLocal, utcnow
from lensdock.core.models import JobSequence


def next_job_no(now: datetime = utcnow()) -> str:
    seq_date = now.strftime("%Y%m%d")
    session = SessionLocal()
    try:
        row = session.execute(
            select(JobSequence).where(JobSequence.seq_date == seq_date).with_for_update()
        ).scalar_one_or_none()
        if row is None:
            last_no = 1
            session.add(JobSequence(seq_date=seq_date, last_no=last_no))
        else:
            row.last_no += 1
            last_no = row.last_no
        session.commit()
        return f"AN-{seq_date}-{last_no:06d}"
    except Exception:
        session.rollback()
        raise
    finally:
        session.close()
