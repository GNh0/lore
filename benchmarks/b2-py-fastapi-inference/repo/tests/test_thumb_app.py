from io import BytesIO

from fastapi.testclient import TestClient
from PIL import Image

from lensdock.images.thumb_app import thumb_app
from tests.fakes import make_jpeg_bytes


def test_render_thumbnail_success():
    client = TestClient(thumb_app)
    raw = make_jpeg_bytes(400, 200)
    resp = client.post(
        "/render",
        params={"max_edge": 100},
        content=raw,
        headers={"Content-Type": "image/jpeg"},
    )
    assert resp.status_code == 200
    assert resp.headers["content-type"] == "image/jpeg"
    assert resp.headers["x-thumb-size"] == "100x50"
    rendered = Image.open(BytesIO(resp.content))
    assert rendered.size == (100, 50)


def test_render_thumbnail_empty_400():
    client = TestClient(thumb_app)
    resp = client.post("/render", content=b"")
    assert resp.status_code == 400
    assert resp.json() == {"detail": "빈 요청입니다."}


def test_render_thumbnail_invalid_image_415():
    client = TestClient(thumb_app)
    resp = client.post("/render", content=b"not an image")
    assert resp.status_code == 415
    assert resp.json() == {"detail": "지원하지 않는 이미지 형식입니다."}


def test_render_thumbnail_validation_422_default_shape():
    client = TestClient(thumb_app)
    resp = client.post("/render", params={"max_edge": 8}, content=make_jpeg_bytes())
    assert resp.status_code == 422
    body = resp.json()
    assert "detail" in body
    assert isinstance(body["detail"], list)
