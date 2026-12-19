# View images

## Rules

1. Pair each image with one region JSON object. Check pixels yourself because tools check numbers. Attach only to a saved doc. Changed assets create a version without history.
2. Use supplied or authorized images only.
3. Never capture against a production DB. Remove secrets and personal data from image and labels before upload.
4. Without an image follow [numbering rules](../SKILL.md#always).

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
| doc_key | Match saved key | Except for keys containing `/` keep doc and identity and report blocked attachment | Schema |
| One or more views | Set `view` to `form` for a single view. LORE inserts the image under `### 화면 구성` in the opening section, adding the heading if absent. For multiple views use each heading's name per `view_heading` (`Orders` for Orders 뷰 or Orders 탭, also `tab:Orders` for Orders 탭). LORE inserts images under view headings | No whole form for multiple views | Asset guard |
| Image | Supply PNG, JPEG or static SVG basename, `size` as pixel width and height and `bounds` as x, y, width and height. Use `null` bounds off image | No scripts or external references | Asset guard |
| Regions | Assign unique IDs per view. Omit `no` for automatic numbering of placed regions top to bottom then left to right. Reuse IDs and numbers for repeated regions with `shared: true`. Set `hidden_at_runtime: true` to list regions hidden during use | Never edit generated image block or 실행 중 숨김 rows | Asset guard |

## Numbered tables

1. Under each image use `번호 | 이름 | 하는 일 | 관련` tables without a separate legend. Cover every captured number exactly once per view with no extras. Use only circled numbers. Combine caption and action in one cell (`⑫ ⑬`) and leave unnumbered cells blank.
2. Cover shared toolbar numbers across all views with one table in the first view. List other shared regions once in the first containing view.

## Attach

1. For replacement inspect `docs_asset_list`. Preserve numbers when possible. Stop and report if old assets block new tables and renumbering is unavoidable because body and image cannot be swapped atomically.
2. [Check](ledger.md#check-and-save) with parsed `captures` even if the body is unchanged. Save a [new doc](write.md) or [changed body](change.md) first if needed and keep the current saved hash.
3. Call `docs_asset_put` with the latest hash as `base_hash`, parsed capture, `view` matching `capture.view` and image bytes encoded per tool schema. For multiple views send `assets` in one call with one hash.
4. For one view with a local server you may instead run `lore asset put <image> <capture.json> --key <key> --view <view> --base-hash <hash>`.
5. On number rejection fix table or capture and retry the whole batch. On conflict refresh `docs_get`, recheck and retry with the current hash. Read version, hash and `export.status`. Treat `duplicate: true` as unchanged. For portable copies move exported Markdown with its `<key>.assets/` folder.
