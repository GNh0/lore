import json
import logging
from pathlib import Path
import signal

from lensdock.core.config import get_settings
from lensdock.core.db import SessionLocal, utcnow
from lensdock.core.logging import configure_logging
from lensdock.integrations.queue import JobQueue, get_queue
from lensdock.worker.handlers import (
    handle_analysis_job,
    handle_thumbnail,
    handle_webhook_delivery,
)
from lensdock.worker.scheduler import build_scheduler

logger = logging.getLogger(__name__)

HANDLERS = {
    "analysis.run": handle_analysis_job,
    "webhook.deliver": handle_webhook_delivery,
    "image.thumbnail": handle_thumbnail,
}

_stop = False


def _dead_letter(msg: dict, reason: str) -> None:
    now = utcnow()
    dl_dir = Path(get_settings().dead_letter_dir)
    dl_dir.mkdir(parents=True, exist_ok=True)
    path = dl_dir / f"dead-{now:%Y%m%d}.jsonl"
    line = json.dumps(
        {"at": now.isoformat(), "reason": reason, "message": msg},
        ensure_ascii=False,
    )
    with path.open("a", encoding="utf-8") as fh:
        fh.write(line + "\n")


def process_next(queue: JobQueue, timeout: int = 5) -> bool:
    msg = queue.pop(timeout)
    if msg is None:
        return False

    handler = HANDLERS.get(msg.get("type"))
    if handler is None:
        logger.warning("unknown job type: %s", msg.get("type"))
        _dead_letter(msg, "unknown type")
        return True

    try:
        with SessionLocal() as db:
            handler(db, msg)
    except Exception as exc:
        logger.exception("handler failed for %s", msg.get("type"))
        _dead_letter(msg, repr(exc))

    return True


def main() -> None:
    global _stop
    configure_logging()
    _stop = False

    def _handle_signal(_signum, _frame) -> None:
        global _stop
        _stop = True

    signal.signal(signal.SIGINT, _handle_signal)
    signal.signal(signal.SIGTERM, _handle_signal)

    scheduler = build_scheduler()
    scheduler.start()
    queue = get_queue()
    try:
        while not _stop:
            process_next(queue)
    finally:
        scheduler.shutdown(wait=False)
