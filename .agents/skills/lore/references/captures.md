# View images

How to attach view images to a saved doc and write the numbered tables that explain them. Read this when the user supplies an image or asks for captures.
A capture is one image plus one JSON object that lists the regions drawn on it. LORE checks the numbers, not the pixels.

## Rules

1. Save the doc first. Images attach to a saved version and create a new version without history.
2. Use images the user supplies or allows you to take. When `docs_checklist` returns `capture`, treat its `command` as a hint and run it only when the user agrees. No built-in profile defines one.
3. Never take a capture against a production database. Remove secrets and personal data from the image and its labels before upload.
4. Without an image, write the doc without one. Leave the cells of a **번호** column the template has empty, and add no number column to a table that has none: LORE checks numbers only for a doc with a capture.

## Capture object

```json
{ "format": "lore-capture/1", "doc_key": "OrderEntry", "view": "form", "image": "order-entry.png", "size": [1280, 720],
  "regions": [
    { "id": "search", "label": "조회", "kind": "button", "bounds": [16, 12, 80, 28], "no": 1 },
    { "id": "orders", "label": "주문 목록", "kind": "grid", "bounds": [16, 96, 1240, 560] },
    { "id": "audit", "label": "변경 정보", "kind": "group", "bounds": null, "hidden_at_runtime": true }
  ] }
```

| Field | Content |
|---|---|
| `doc_key` | The doc key. |
| `view` | `form` for a single-view doc. Otherwise the view name as in its heading: `Orders` or `tab:Orders` for `## Orders 탭`. `docs_checklist` returns the heading pattern as `view_heading`. |
| `image` | Base name of the image file. PNG, JPEG or a static SVG without scripts or external references. 8 MiB at most. |
| `size` | `[width, height]` in pixels. |
| `regions[].id`, `label`, `kind` | Unique `id` per view. `kind` is `button`, `grid`, `input`, `group`, `area` or `other`. |
| `regions[].bounds` | `[x, y, width, height]`, or `null` for a region that is not on the image. |
| `regions[].no` | 1–50. Leave it out and LORE numbers placed regions top to bottom, then left to right. |
| `regions[].shared` | `true` for a region that repeats in several views with the same `id` and `no`. |
| `regions[].hidden_at_runtime` | `true` adds an **실행 중 숨김** row under the image. |

## Numbered tables

1. Under each image, explain the numbers in tables with the header `번호 | 이름 | 하는 일 | 관련`. Do not write a separate legend.
2. Write numbers only as circled digits: `①`, `②`. Never `1번`.
3. Cover every captured number exactly once per view. A number that is not in the capture is an error.
4. Put a caption and its actionable region in one cell (`⑫ ⑬`). Leave the cell empty for a region without a number.
5. Put a toolbar shared by all views in the first view as one table. Its numbers cover the same numbers in every view: do not repeat those rows.
6. Document any other `shared: true` region once, in the first view that contains it.

## Layout

- Single view: keep the heading `### 화면 구성` under the first section. LORE inserts the image there. The profile's per-view sections follow as `###` siblings, in the order of `sections`.
- Several views: LORE inserts each image right under its view heading. Attach only per-view captures and leave out the whole `form` capture.
- LORE writes the image block and the **실행 중 숨김** rows. Do not edit that block or write notes about the capture into the body.

## Attach

1. Add `captures: [capture, ...]` to the `docs_check` call for the draft. It checks the number sets before any image exists.
2. Save the doc and keep the returned `hash`.
3. Call `docs_asset_put({project, key, type, module, base_hash, view, image, capture})` for one view. For several views, send `assets: [{view, image, capture}, ...]` in one call with one `base_hash`: 50 views and 32 MiB in total at most.
4. `image` is the canonical Base64 of the image bytes, not a path or a data URL. `capture` is the parsed object, not a string. `view` equals `capture.view`.
5. From a shell, run `lore asset put <image> <capture.json> --key <key> --view <view> --base-hash <hash>` for one view.
6. Read `version`, `hash` and `export.status` in the response. `duplicate: true` means nothing changed.
7. Call `docs_asset_list({project, key, type, module})` to see which images a version holds.

Example rejection: `[Orders 탭] 21행: 캡처에 없는 번호: ③`. Fix the table or the capture and send the whole batch again.
When `base_hash` is rejected, call `docs_get` for the current `hash` and retry.
A portable copy is the exported Markdown file together with its `<key>.assets/` folder. Move them together.
