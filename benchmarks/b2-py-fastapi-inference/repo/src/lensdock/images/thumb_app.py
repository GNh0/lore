from io import BytesIO

from fastapi import FastAPI, HTTPException, Query, Request, Response
from PIL import Image, UnidentifiedImageError

thumb_app = FastAPI()


@thumb_app.post("/render")
async def render_thumbnail(
    request: Request,
    max_edge: int = Query(default=256, ge=16, le=1024),
) -> Response:
    body = await request.body()
    if not body:
        raise HTTPException(status_code=400, detail="빈 요청입니다.")
    try:
        img = Image.open(BytesIO(body))
        img.load()
    except UnidentifiedImageError as exc:
        raise HTTPException(
            status_code=415, detail="지원하지 않는 이미지 형식입니다."
        ) from exc

    img = img.convert("RGB")
    img.thumbnail((max_edge, max_edge))
    out = BytesIO()
    img.save(out, format="JPEG", quality=85)
    width, height = img.size
    return Response(
        content=out.getvalue(),
        media_type="image/jpeg",
        headers={"X-Thumb-Size": f"{width}x{height}"},
    )
