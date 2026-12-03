from dataclasses import dataclass
import json
import subprocess

from lensdock.core.config import get_settings


@dataclass
class ImageInfo:
    width: int
    height: int
    format: str


class ProbeError(Exception):
    pass


def probe_image(data: bytes) -> ImageInfo:
    settings = get_settings()
    try:
        proc = subprocess.run(
            [settings.imgprobe_bin, "--json", "-"],
            input=data,
            capture_output=True,
            timeout=5,
        )
    except subprocess.TimeoutExpired as exc:
        raise ProbeError("timeout") from exc

    if proc.returncode != 0:
        stderr_text = proc.stderr.decode("utf-8", errors="replace").strip()
        first_line = stderr_text.splitlines()[0] if stderr_text else "probe failed"
        raise ProbeError(first_line)

    try:
        payload = json.loads(proc.stdout.decode("utf-8"))
    except (UnicodeDecodeError, ValueError) as exc:
        raise ProbeError("bad output") from exc

    if not isinstance(payload, dict):
        raise ProbeError("bad output")
    width = payload.get("width")
    height = payload.get("height")
    if (
        not isinstance(width, int)
        or isinstance(width, bool)
        or not isinstance(height, int)
        or isinstance(height, bool)
    ):
        raise ProbeError("bad output")
    fmt = payload.get("format", "")
    return ImageInfo(width=width, height=height, format=str(fmt))
