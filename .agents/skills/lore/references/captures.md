# View images

## Rules

1. Capture = image + region JSON. Check pixels yourself; tools check numbers. Attach to saved doc only; a change creates a version without history.
2. Use supplied or authorized images only.
3. Never capture against production DB. Remove secrets and personal data from image and labels.
4. Without an image follow [Always](../SKILL.md#always).

## Capture object

```json
{ "format": "lore-capture/1", "doc_key": "OrderEntry", "view": "form", "image": "order-entry.png", "size": [1280, 720],
  "regions": [
    { "id": "search", "label": "조회", "kind": "button", "bounds": [16, 12, 80, 28], "no": 1 },
    { "id": "orders", "label": "주문 목록", "kind": "grid", "bounds": [16, 96, 1240, 560] },
    { "id": "audit", "label": "변경 정보", "kind": "group", "bounds": null, "hidden_at_runtime": true }
  ] }
```

| Case | Do | Not / exception | Checked by |
|---|---|---|---|
| doc_key | Match saved key | Slash key unsupported: keep doc and identity, report blocked attachment | Schema |
| Single / multiple views | `view`: `form` for one view, else the heading name (Orders for Orders 뷰 or Orders 탭; tab:Orders also valid). LORE inserts the image under 화면 구성 of the opening section, or under each view heading | Follow `view_heading`; no whole form for multiple views | Asset guard |
| Image | PNG, JPEG or static SVG basename, pixel width/height and bounds x/y/width/height | No scripts/external refs; null bounds off image | Asset guard |
| Regions | Unique IDs per view. Unnumbered placed regions auto-number top then left. Reuse shared IDs and numbers (`shared: true`). `hidden_at_runtime: true` marks a region hidden while running | Don't edit generated block or 실행 중 숨김 rows | Asset guard |

## Numbered tables

1. Under image use `번호 | 이름 | 하는 일 | 관련`, no legend. Every captured number exactly once per view, no extras. Circled only; caption and action together (`⑫ ⑬`); unnumbered blank.
2. Shared toolbar once in first view, covering all views. Other shared regions once in first containing view.

## Attach

1. For replacement inspect `docs_asset_list`. Preserve numbers; stop and report if old assets block new tables and renumbering is unavoidable. No atomic body/image swap.
2. Add parsed `captures` to draft `docs_check`. Save the changed body first as a [doc-only update](change.md); keep the current hash.
3. Call `docs_asset_put` with latest `base_hash`, matching view and capture.view, parsed capture and canonical Base64 bytes. Batch views via `assets`; plan for 8 MiB/image, 32 MiB total.
4. Local single-view alternative: `lore asset put <image> <capture.json> --key <key> --view <view> --base-hash <hash>`.
5. On number rejection fix table or capture and retry whole batch. On conflict refresh `docs_get` and recheck. Read version, hash and `export.status`; duplicate means unchanged. Move exported Markdown with `<key>.assets/`.
