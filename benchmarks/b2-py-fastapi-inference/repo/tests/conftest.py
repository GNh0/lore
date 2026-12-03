import os
from pathlib import Path
import shutil
import subprocess
import tempfile

_REAL_SUBPROCESS_RUN = subprocess.run

_TMP_ROOT = Path(tempfile.mkdtemp(prefix="lensdock-pytest-"))
_SHARE_DIR = _TMP_ROOT / "share"
_DEAD_DIR = _TMP_ROOT / "dead"
_SHARE_DIR.mkdir(parents=True, exist_ok=True)
_DEAD_DIR.mkdir(parents=True, exist_ok=True)

os.environ["DATABASE_URL"] = f"sqlite:///{(_TMP_ROOT / 'core.db').as_posix()}"
os.environ["METER_DATABASE_URL"] = f"sqlite:///{(_TMP_ROOT / 'meter.db').as_posix()}"
os.environ["OBJECT_STORE_BACKEND"] = "memory"
os.environ["APP_ENV"] = "test"
os.environ["REPORT_SHARE_DIR"] = str(_SHARE_DIR)
os.environ["DEAD_LETTER_DIR"] = str(_DEAD_DIR)
os.environ["OPS_ALERT_GATEWAY"] = "localhost:2525"
os.environ["OPS_ALERT_TO"] = "ops@dalmaru.example"

import fakeredis
from fastapi.testclient import TestClient
import pytest
import redis
from sqlalchemy import text

from lensdock.admin.models import ClientApp
from lensdock.analyses.models import ModelCatalog
from lensdock.core.config import get_settings
from lensdock.core.db import Base, SessionLocal, engine, meter_engine, utcnow
from lensdock.core.security import hash_api_key
from lensdock.integrations import imgprobe, mailer, object_store, queue as queue_mod
from lensdock.integrations import vision_client as vision_mod
from lensdock.main import create_app
from tests.fakes import FakeSMTP, FakeVisionServer, make_probe_result


@pytest.fixture(scope="session", autouse=True)
def init_databases():
    Base.metadata.create_all(engine)
    with engine.begin() as conn:
        conn.execute(
            text(
                "CREATE TABLE IF NOT EXISTS quota_override ("
                "client_id INTEGER PRIMARY KEY, "
                "monthly_limit INTEGER NOT NULL, "
                "valid_until DATE NOT NULL, "
                "memo TEXT)"
            )
        )
    with meter_engine.begin() as conn:
        conn.execute(
            text(
                "CREATE TABLE IF NOT EXISTS usage_ledger ("
                "id INTEGER PRIMARY KEY, "
                "client_code TEXT, "
                "job_no TEXT, "
                "model_code TEXT, "
                "units INTEGER, "
                "occurred_at TIMESTAMP)"
            )
        )
    yield
    engine.dispose()
    meter_engine.dispose()
    shutil.rmtree(_TMP_ROOT, ignore_errors=True)


@pytest.fixture(autouse=True)
def clean_state(monkeypatch):
    get_settings.cache_clear()
    object_store.get_object_store.cache_clear()
    queue_mod.get_queue.cache_clear()

    fake_redis = fakeredis.FakeRedis()
    monkeypatch.setattr(redis.Redis, "from_url", lambda *args, **kwargs: fake_redis)

    def _fake_run(cmd, *args, **kwargs):
        if (
            isinstance(cmd, (list, tuple))
            and len(cmd) >= 3
            and cmd[1] == "-m"
            and cmd[2] == "lensdock.tools.hash_worker"
        ):
            return _REAL_SUBPROCESS_RUN(cmd, *args, **kwargs)
        return make_probe_result(640, 480, "jpeg")

    monkeypatch.setattr(imgprobe.subprocess, "run", _fake_run)

    vision_server = FakeVisionServer()
    monkeypatch.setattr(vision_mod, "get_vision_client", vision_server.build_client)
    from lensdock.analyses import runner as runner_mod
    from lensdock.admin import cli as cli_mod

    monkeypatch.setattr(runner_mod, "get_vision_client", vision_server.build_client)
    monkeypatch.setattr(cli_mod, "get_vision_client", vision_server.build_client)

    FakeSMTP.sent.clear()
    FakeSMTP.fail_with = None
    monkeypatch.setattr(mailer.smtplib, "SMTP", FakeSMTP)

    with engine.begin() as conn:
        for table in reversed(Base.metadata.sorted_tables):
            conn.execute(table.delete())
        conn.execute(text("DELETE FROM quota_override"))
    with meter_engine.begin() as conn:
        conn.execute(text("DELETE FROM usage_ledger"))

    for folder in (_SHARE_DIR, _DEAD_DIR):
        if folder.exists():
            shutil.rmtree(folder)
        folder.mkdir(parents=True, exist_ok=True)

    yield {
        "redis": fake_redis,
        "vision": vision_server,
        "smtp": FakeSMTP,
        "share_dir": _SHARE_DIR,
        "dead_dir": _DEAD_DIR,
    }


@pytest.fixture
def db():
    session = SessionLocal()
    try:
        yield session
    finally:
        session.close()


@pytest.fixture
def client():
    app = create_app()
    return TestClient(app, raise_server_exceptions=False)


@pytest.fixture
def seed_client(db):
    def _create(
        code: str = "ACME01",
        name: str = "Acme Partner",
        api_key: str = "ld_test_secret_key_01",
        status: str = "A",
        plan: str = "P",
        monthly_quota: int = 100,
    ) -> tuple[ClientApp, str]:
        row = ClientApp(
            code=code,
            name=name,
            api_key_hash=hash_api_key(api_key),
            status=status,
            plan=plan,
            monthly_quota=monthly_quota,
            created_at=utcnow(),
        )
        db.add(row)
        db.commit()
        db.refresh(row)
        return row, api_key

    return _create


@pytest.fixture
def seed_model(db):
    def _create(
        code: str = "cls-general-v1",
        name: str = "General Classifier",
        provider_model: str = "cls-general-v1",
        postprocessor: str | None = "labels",
        max_pixels: int = 4_000_000,
        enabled: bool = True,
    ) -> ModelCatalog:
        row = ModelCatalog(
            code=code,
            name=name,
            provider_model=provider_model,
            postprocessor=postprocessor,
            max_pixels=max_pixels,
            enabled=enabled,
            created_at=utcnow(),
        )
        db.add(row)
        db.commit()
        return row

    return _create
