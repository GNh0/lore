# Web app profile

Read this guide to trace a Vue or React web app and place its contract in the matching doc sections.

## Choose the doc

| Order | Doc type | Entry to read first |
| --- | --- | --- |
| 1 | `page` | Read the Vue router record or Next.js page registration. Follow route inputs to rendering, events, state and requests. |
| 2 | `server-route` | Read the method and full path, including router prefixes. Follow the middleware, handler and response mapping in order. |
| 3 | `server-action` | Read the caller and exported action. Trace arguments, validation, writes, returned values and navigation. Do not invent an HTTP method or path. A command the manifest declares also takes this type, with the declared name as key. |
| 4 | `store` | Read the shared state declaration and at least two subscribers. Follow initial values, actions and persistence. |
| 5 | `component` | Read the shared UI declaration and at least two parents. Follow props and slots to rendering and emitted events. |
| 6 | `api-client` | Read the exported request wrapper. Follow arguments to request fields, then map responses and failures. |

Use the first applicable kind after reading the registration. Use the inherited `routine` for shared internal units that meet the generic routine rule. Keep other internal units in the caller's doc.

Call `docs_resolve_key` with `file` and `type` after establishing the kind. File rules recognize Vue views and components, Next.js App Router `page` and `route` files below a route segment, and Pages Router `pages` files and `pages/api` handlers. Pass `type: "server-route"` for a registered `pages/api` handler because the broader page rule also matches its path. A file rule proposes an identifier, not a URL. Confirm the route and module from registration and project settings. For files outside these rules, including a root App Router entry, pass the confirmed `member` or `key`. Use an explicit identifier for each registered method or action when one file declares several.

Call `docs_checklist({project, type, key, module})` for the selected kind. Add `view_names` only for a `page` with distinct controls or actions by mode. Keep **개요**, **개발 참고**, and **변경 이력** outside views. Without a capture, follow rule 4 of the LORE skill's `references/captures.md`.

## Contract and sections

| Contract item | Where to put it |
| --- | --- |
| Start, purpose and source identifier | **개요** in one or two sentences. Use the registered path for a page and the method plus path for an HTTP endpoint. |
| Inputs, origins, types, required fields and defaults | Page **화면 구성**, server route **요청**, or **입력**. Use one row per input. |
| Conditions, branches, calculations, assigned values and loops | **사용자 동작** or **처리 흐름**. For a wrapper, trace argument mapping in **요청**. For a store, put action conditions in **상태 변경**. |
| Initial state, value lists and comparisons | **상태**, or the relevant condition in the processing section. |
| Reads, filters, order, limits and external calls | **호출 API** or **처리 흐름**. In a wrapper, show request fields in **요청**. |
| Writes, target fields, value origins and subscriber updates | **결과** or **상태 변경**. Put transaction bounds and rollback conditions in **처리 흐름**. |
| Returned status and body, emitted events and display | **결과**, **이벤트 및 결과**, or page **사용자 동작**. Use one row per result and condition. |
| Errors, conditions, responses and cleanup | **제한 및 오류**. Match each **상황** row to the ledger's `row`. |
| Settings and open findings | Use setting names in **입력** or **개발 참고**. Place each marker in the affected section and record the open finding in the ledger. |

Name connection operations as the skill's connection docs say: `색 목록 불러오기` in **호출 API** is `api/swatches#색 목록 불러오기` in an `operation` node.

## Evidence

| Type | What to cite |
| --- | --- |
| `route_entry` | Router record, endpoint registration, or other declaration and caller that identify the doc's start. |
| `state` | Initializer, subscription, or assignment that establishes a state value. |
| `input`, `data_flow`, `output`, `error` | Declaration, processing path, result, or error as listed in the evidence table of `profiles/generic/guide.md`. |
| `call_site`, `source`, `config_loader` | Call to an action, routine or external operation; source declaration; code that reads the setting. `store` and `component` take no `call_site`: cite their subscribers and parents as `route_entry`. |

Link a route or form field to the called `param`, and link the returned `result` to its display `field`. For example, connect `모음` to `loadSwatches.collection` and `loadSwatches.swatches` to `색 목록`. Cite the binding for each hop.

Request `include: ["example"]` for the `page` checklist to receive the example and ledger together.
