from io import BytesIO
import json
import subprocess

import httpx
from PIL import Image

from lensdock.integrations.vision_client import VisionModelClient


def make_jpeg_bytes(width: int = 64, height: int = 48, color: tuple[int, int, int] = (120, 80, 200)) -> bytes:
    img = Image.new("RGB", (width, height), color)
    buf = BytesIO()
    img.save(buf, format="JPEG")
    return buf.getvalue()


def make_probe_result(
    width: int = 640,
    height: int = 480,
    fmt: str = "jpeg",
    returncode: int = 0,
    stderr: bytes = b"",
    stdout: bytes | None = None,
) -> subprocess.CompletedProcess:
    if stdout is None:
        stdout = json.dumps({"width": width, "height": height, "format": fmt}).encode("utf-8")
    return subprocess.CompletedProcess(
        args=["imgprobe", "--json", "-"],
        returncode=returncode,
        stdout=stdout,
        stderr=stderr,
    )


class FakeVisionServer:
    def __init__(self) -> None:
        self.infer_responses: list[httpx.Response | Exception] = []
        self.models_response: httpx.Response | Exception | None = None
        self.requests: list[httpx.Request] = []

    def default_infer_response(self) -> httpx.Response:
        return httpx.Response(
            200,
            json={
                "request_id": "req-001",
                "predictions": [
                    {"label": "cat", "score": 0.91234, "box": [1, 2, 30, 40]},
                    {"label": "animal", "score": 0.55, "box": None},
                    {"label": "noise", "score": 0.1, "box": None},
                ],
                "units": 2,
            },
        )

    def default_models_response(self) -> httpx.Response:
        return httpx.Response(
            200,
            json={
                "models": [
                    {
                        "id": "cls-general-v1",
                        "display_name": "General Classifier",
                        "kind": "labels",
                        "max_pixels": 4_000_000,
                    },
                    {
                        "id": "det-retail-v1",
                        "display_name": "Retail Detector",
                        "kind": "boxes",
                        "max_pixels": 8_000_000,
                    },
                ]
            },
        )

    def handler(self, request: httpx.Request) -> httpx.Response:
        self.requests.append(request)
        if request.url.path == "/v1/infer":
            if self.infer_responses:
                nxt = self.infer_responses.pop(0)
                if isinstance(nxt, Exception):
                    raise nxt
                return nxt
            return self.default_infer_response()
        if request.url.path == "/v1/models":
            if self.models_response is not None:
                if isinstance(self.models_response, Exception):
                    raise self.models_response
                return self.models_response
            return self.default_models_response()
        return httpx.Response(404)

    def build_client(self) -> VisionModelClient:
        return VisionModelClient(
            base_url="http://vision.test",
            api_key="test-vision-key",
            timeout=5,
            transport=httpx.MockTransport(self.handler),
        )


class FakeSMTP:
    sent: list[dict] = []
    fail_with: Exception | None = None

    def __init__(self, host: str, port: int, timeout: float = 10):
        self.host = host
        self.port = port
        self.timeout = timeout

    def __enter__(self) -> "FakeSMTP":
        if self.fail_with is not None:
            raise self.fail_with
        return self

    def __exit__(self, exc_type, exc, tb) -> bool:
        return False

    def send_message(self, msg) -> None:
        if self.fail_with is not None:
            raise self.fail_with
        self.sent.append(
            {
                "host": self.host,
                "port": self.port,
                "subject": msg["Subject"],
                "from": msg["From"],
                "to": msg["To"],
                "body": msg.get_content(),
            }
        )
