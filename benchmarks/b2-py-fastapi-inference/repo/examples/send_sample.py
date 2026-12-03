import os
import sys

import httpx

SAMPLE_URL = "https://samples.dalmaru.example/cat.jpg"


def main() -> None:
    base_url = os.environ.get("LENSDOCK_BASE_URL", "http://localhost:8000").rstrip("/")
    api_key = os.environ.get("LENSDOCK_API_KEY", "")
    if not api_key:
        print("LENSDOCK_API_KEY is required", file=sys.stderr)
        sys.exit(1)

    with httpx.Client(timeout=15) as client:
        sample = client.get(SAMPLE_URL)
        sample.raise_for_status()
        resp = client.post(
            f"{base_url}/v1/images",
            headers={"X-Api-Key": api_key},
            files={"file": ("cat.jpg", sample.content, "image/jpeg")},
        )
        resp.raise_for_status()
        print(resp.json())


if __name__ == "__main__":
    main()
