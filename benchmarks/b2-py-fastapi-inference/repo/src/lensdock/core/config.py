from functools import lru_cache

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    app_env: str = "local"

    database_url_override: str | None = Field(default=None, validation_alias="DATABASE_URL")
    db_host: str = "localhost"
    db_port: int = 5432
    db_user: str = "lensdock"
    db_password: str = ""
    db_name: str = "lensdock_core"

    meter_database_url_override: str | None = Field(
        default=None, validation_alias="METER_DATABASE_URL"
    )
    meter_db_host: str = "localhost"
    meter_db_port: int = 5432
    meter_db_user: str = "meter_rw"
    meter_db_password: str = ""
    meter_db_name: str = "meterhub_db"
    meter_enabled: bool = True

    object_store_endpoint_url: str = "http://localhost:9000"
    object_store_bucket: str = "lensdock-images"
    object_store_access_key: str = ""
    object_store_secret_key: str = ""
    object_store_backend: str = "s3"

    queue_broker_url: str = "redis://localhost:6379/0"
    job_queue_key: str = "lensdock:jobs"

    vision_model_api_url: str = "http://localhost:8200"
    vision_model_api_key: str = ""
    vision_timeout_seconds: int = 20

    thumbnail_service_url: str = "http://127.0.0.1:8101"
    thumbnail_max_edge: int = 256

    imgprobe_bin: str = "imgprobe"

    report_share_dir: str = ""
    dead_letter_dir: str = "./var/dead-letter"

    ops_alert_gateway: str = ""
    ops_alert_from: str = "lensdock@dalmaru.example"
    ops_alert_to: str = ""

    max_upload_bytes: int = 10485760
    default_retention_days: int = 30
    max_retention_days: int = 365
    result_retention_days: int = 180

    webhook_timeout_seconds: int = 5
    webhook_max_attempts: int = 5

    stale_running_minutes: int = 30
    orphan_queued_minutes: int = 10

    cleanup_hour: int = 2

    @property
    def database_url(self) -> str:
        if self.database_url_override:
            return self.database_url_override
        return (
            f"postgresql+psycopg://{self.db_user}:{self.db_password}"
            f"@{self.db_host}:{self.db_port}/{self.db_name}"
        )

    @property
    def meter_database_url(self) -> str:
        if self.meter_database_url_override:
            return self.meter_database_url_override
        return (
            f"postgresql+psycopg://{self.meter_db_user}:{self.meter_db_password}"
            f"@{self.meter_db_host}:{self.meter_db_port}/{self.meter_db_name}"
        )


@lru_cache
def get_settings() -> Settings:
    return Settings()
