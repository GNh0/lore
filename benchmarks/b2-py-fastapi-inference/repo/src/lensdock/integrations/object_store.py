from functools import lru_cache
from typing import Protocol

import boto3
from botocore.exceptions import BotoCoreError, ClientError

from lensdock.core.config import get_settings
from lensdock.core.retry import retry_on


class ObjectStoreError(Exception):
    pass


class ObjectStore(Protocol):
    def put_object(self, key: str, data: bytes, content_type: str) -> None: ...
    def get_object(self, key: str) -> bytes: ...
    def delete_object(self, key: str) -> None: ...
    def presign_get(self, key: str, expires_in: int) -> str: ...


class S3ObjectStore:
    def __init__(self, endpoint_url: str, bucket: str, access_key: str, secret_key: str):
        self._bucket = bucket
        self._client = boto3.client(
            "s3",
            endpoint_url=endpoint_url,
            aws_access_key_id=access_key,
            aws_secret_access_key=secret_key,
            region_name="us-east-1",
        )

    @retry_on(ObjectStoreError, attempts=3, delay=0.2)
    def put_object(self, key: str, data: bytes, content_type: str) -> None:
        try:
            self._client.put_object(
                Bucket=self._bucket,
                Key=key,
                Body=data,
                ContentType=content_type,
            )
        except (BotoCoreError, ClientError) as exc:
            raise ObjectStoreError(str(exc)) from exc

    @retry_on(ObjectStoreError, attempts=3, delay=0.2)
    def get_object(self, key: str) -> bytes:
        try:
            resp = self._client.get_object(Bucket=self._bucket, Key=key)
            return resp["Body"].read()
        except (BotoCoreError, ClientError) as exc:
            raise ObjectStoreError(str(exc)) from exc

    def delete_object(self, key: str) -> None:
        try:
            self._client.delete_object(Bucket=self._bucket, Key=key)
        except (BotoCoreError, ClientError) as exc:
            raise ObjectStoreError(str(exc)) from exc

    def presign_get(self, key: str, expires_in: int) -> str:
        try:
            return self._client.generate_presigned_url(
                "get_object",
                Params={"Bucket": self._bucket, "Key": key},
                ExpiresIn=expires_in,
            )
        except (BotoCoreError, ClientError) as exc:
            raise ObjectStoreError(str(exc)) from exc


@lru_cache
def get_object_store() -> ObjectStore:
    settings = get_settings()
    if settings.object_store_backend == "memory":
        from lensdock.integrations.memory_store import InMemoryObjectStore

        return InMemoryObjectStore()
    return S3ObjectStore(
        endpoint_url=settings.object_store_endpoint_url,
        bucket=settings.object_store_bucket,
        access_key=settings.object_store_access_key,
        secret_key=settings.object_store_secret_key,
    )
