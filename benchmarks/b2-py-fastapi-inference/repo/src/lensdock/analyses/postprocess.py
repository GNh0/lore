def post_labels(preds: list[dict]) -> list[dict]:
    kept = [p for p in preds if p["score"] >= 0.2]
    kept.sort(key=lambda p: p["score"], reverse=True)
    return kept[:5]


def post_boxes(preds: list[dict]) -> list[dict]:
    kept = [p for p in preds if p.get("box") and p["score"] >= 0.5]
    kept.sort(key=lambda p: p["score"], reverse=True)
    return kept[:20]


def post_ocr(preds: list[dict]) -> list[dict]:
    kept = [p for p in preds if p["score"] >= 0.6]
    if not kept:
        return []
    return [
        {
            "label": " ".join(p["label"] for p in kept),
            "score": min(p["score"] for p in kept),
            "box": None,
        }
    ]
