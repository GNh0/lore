from fastapi import Depends, FastAPI
from fastapi.responses import JSONResponse
from sqlalchemy import text
from sqlalchemy.orm import Session

from lensdock import __version__
from lensdock.analyses.router import (
    models_router,
    router as analyses_router,
)
from lensdock.core.db import get_db
from lensdock.core.errors import register_exception_handlers
from lensdock.images.router import router as images_router
from lensdock.integrations.queue import get_queue
from lensdock.webhooks.router import router as webhooks_router


def create_app() -> FastAPI:
    app = FastAPI(title="LensDock", version=__version__)
    register_exception_handlers(app)

    app.include_router(images_router)
    app.include_router(analyses_router, prefix="/v1/analyses")
    app.include_router(models_router, prefix="/v1/models")
    app.include_router(webhooks_router)
    # app.include_router(legacy_router)  # /v0 removed in 1.4

    @app.get("/healthz")
    def health(db: Session = Depends(get_db)):
        db_ok = True
        try:
            db.execute(text("SELECT 1"))
        except Exception:
            db_ok = False

        queue_ok = True
        try:
            queue_ok = bool(get_queue().ping())
        except Exception:
            queue_ok = False

        if db_ok and queue_ok:
            return {"status": "ok", "db": True, "queue": True}
        return JSONResponse(
            status_code=503,
            content={"status": "degraded", "db": db_ok, "queue": queue_ok},
        )

    return app


app = create_app()
