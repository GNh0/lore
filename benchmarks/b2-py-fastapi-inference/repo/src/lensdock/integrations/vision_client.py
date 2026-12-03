import httpx

from lensdock.core.config import get_settings


class VisionError(Exception):
    pass


class VisionTimeout(VisionError):
    pass


class VisionRateLimited(VisionError):
    pass


class VisionRejected(VisionError):
    def __init__(self, message: str, code: str | None = None):
        super().__init__(message)
        self.code = code


class VisionModelClient:
    def __init__(
        self,
        base_url: str,
        api_key: str,
        timeout: float,
        *,
        transport: httpx.BaseTransport | None = None,
    ):
        self.base_url = base_url.rstrip("/")
        self.api_key = api_key
        self.timeout = timeout
        self._transport = transport

    def infer(self, model: str, image_bytes: bytes, content_type: str) -> dict:
        url = f"{self.base_url}/v1/infer"
        headers = {"Authorization": f"Bearer {self.api_key}"}
        try:
            with httpx.Client(timeout=self.timeout, transport=self._transport) as client:
                resp = client.post(
                    url,
                    files={"image": ("image", image_bytes, content_type)},
                    data={"model": model},
                    headers=headers,
                )
        except httpx.TimeoutException as exc:
            raise VisionTimeout("timeout") from exc
        except httpx.HTTPError as exc:
            raise VisionError(str(exc)) from exc

        if resp.status_code == 429:
            raise VisionRateLimited("rate limited")
        if resp.status_code >= 500:
            raise VisionError(f"upstream {resp.status_code}")
        if resp.status_code >= 400:
            code: str | None = None
            try:
                body = resp.json()
                if isinstance(body, dict):
                    raw_code = body.get("error")
                    if isinstance(raw_code, str):
                        code = raw_code
            except ValueError:
                pass
            raise VisionRejected(f"rejected {resp.status_code}", code=code)
        return resp.json()

    def list_models(self) -> list[dict]:
        url = f"{self.base_url}/v1/models"
        headers = {"Authorization": f"Bearer {self.api_key}"}
        try:
            with httpx.Client(timeout=self.timeout, transport=self._transport) as client:
                resp = client.get(url, headers=headers)
        except httpx.HTTPError as exc:
            raise VisionError(str(exc)) from exc
        if resp.status_code != 200:
            raise VisionError(f"upstream {resp.status_code}")
        return resp.json()["models"]


def get_vision_client() -> VisionModelClient:
    settings = get_settings()
    return VisionModelClient(
        base_url=settings.vision_model_api_url,
        api_key=settings.vision_model_api_key,
        timeout=settings.vision_timeout_seconds,
    )
