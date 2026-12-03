import json
import logging
import subprocess
import sys

logger = logging.getLogger(__name__)


def compute_phash(data: bytes) -> str | None:
    try:
        proc = subprocess.run(
            [sys.executable, "-m", "lensdock.tools.hash_worker"],
            input=data,
            capture_output=True,
            timeout=10,
        )
    except (subprocess.TimeoutExpired, OSError):
        logger.warning("hash worker failed")
        return None

    if proc.returncode != 0:
        logger.warning("hash worker returned %s", proc.returncode)
        return None

    try:
        payload = json.loads(proc.stdout.decode("utf-8"))
    except (UnicodeDecodeError, ValueError):
        logger.warning("hash worker produced invalid json")
        return None

    if not isinstance(payload, dict) or not isinstance(payload.get("phash"), str):
        logger.warning("hash worker missing phash")
        return None
    return payload["phash"]
