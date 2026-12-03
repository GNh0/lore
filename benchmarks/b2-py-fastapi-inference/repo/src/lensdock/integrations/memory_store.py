"""In-memory object store. Tests only."""

from lensdock.integrations.object_store import ObjectStoreError


class InMemoryObjectStore:
    def __init__(self) -> None:
        self.objects: dict[str, tuple[bytes, str]] = {}

    def put_object(self, key: str, data: bytes, content_type: str) -> None:
        self.objects[key] = (data, content_type)

    def get_object(self, key: str) -> bytes:
        if key not in self.objects:
            raise ObjectStoreError("no such key")
        return self.objects[key][0]

    def delete_object(self, key: str) -> None:
        if key not in self.objects:
            raise ObjectStoreError("no such key")
        del self.objects[key]

    def presign_get(self, key: str, expires_in: int) -> str:
        return f"memory://{key}?expires_in={expires_in}"
