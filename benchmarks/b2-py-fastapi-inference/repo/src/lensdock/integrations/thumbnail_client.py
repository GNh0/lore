import httpx

from lensdock.core.config import get_settings


class ThumbnailError(Exception):
    pass


class ThumbnailClient:
    def __init__(self, base_url: str | None = None):
        self.base_url = (base_url or get_settings().thumbnail_service_url).rstrip("/")

    def render(self, image_bytes: bytes, content_type: str, max_edge: int) -> bytes:
        url = f"{self.base_url}/render"
        try:
            with httpx.Client(timeout=10) as client:
                resp = client.post(
                    url,
                    params={"max_edge": max_edge},
                    content=image_bytes,
                    headers={"Content-Type": content_type},
                )
        except httpx.HTTPError as exc:
            raise ThumbnailError(str(exc)) from exc
        if resp.status_code != 200:
            raise ThumbnailError(f"thumbnail error {resp.status_code}")
        return resp.content
