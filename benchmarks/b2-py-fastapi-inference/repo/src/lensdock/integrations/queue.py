from functools import lru_cache
import json

import redis

from lensdock.core.config import get_settings
from lensdock.core.db import utcnow


class JobQueue:
    def __init__(self, client: redis.Redis, key: str):
        self.client = client
        self.key = key

    def enqueue(self, job_type: str, payload: dict, *, priority: int = 5) -> None:
        message = json.dumps(
            {"type": job_type, **payload, "enqueued_at": utcnow().isoformat()},
            ensure_ascii=False,
        )
        if priority >= 8:
            self.client.rpush(self.key, message)
        else:
            self.client.lpush(self.key, message)

    def pop(self, timeout: int = 5) -> dict | None:
        item = self.client.brpop(self.key, timeout=timeout)
        if item is None:
            return None
        _, raw = item
        if isinstance(raw, bytes):
            raw = raw.decode("utf-8")
        return json.loads(raw)

    def ping(self) -> bool:
        return bool(self.client.ping())


@lru_cache
def get_queue() -> JobQueue:
    settings = get_settings()
    client = redis.Redis.from_url(settings.queue_broker_url)
    return JobQueue(client, settings.job_queue_key)
