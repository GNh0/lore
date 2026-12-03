from sqlalchemy import select

from lensdock.admin.models import ClientApp
from lensdock.analyses.models import ModelCatalog
from lensdock.core.db import SessionLocal, utcnow
from lensdock.core.security import hash_api_key, new_api_key


def main() -> None:
    now = utcnow()
    with SessionLocal() as db:
        if (
            db.execute(select(ClientApp).where(ClientApp.code == "DEMO01")).scalar_one_or_none()
            is None
        ):
            key = new_api_key()
            db.add(
                ClientApp(
                    code="DEMO01",
                    name="Dalmaru Demo Partner",
                    api_key_hash=hash_api_key(key),
                    status="A",
                    plan="P",
                    monthly_quota=5000,
                    created_at=now,
                )
            )
            print(f"Created demo client DEMO01 key={key}")

        demo_models = [
            ("cls-general-v1", "General Classifier", "labels", 4_000_000),
            ("det-retail-v1", "Retail Detector", "boxes", 8_000_000),
            ("ocr-doc-v1", "Document OCR", "ocr", 12_000_000),
        ]
        for code, name, kind, max_pixels in demo_models:
            if db.get(ModelCatalog, code) is None:
                db.add(
                    ModelCatalog(
                        code=code,
                        name=name,
                        provider_model=code,
                        postprocessor=kind,
                        max_pixels=max_pixels,
                        enabled=True,
                        created_at=now,
                    )
                )
        db.commit()


if __name__ == "__main__":
    main()
