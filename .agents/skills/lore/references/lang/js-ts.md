# JavaScript and TypeScript

Read `package.json` (main, bin, exports) → tsconfig aliases.

| Case | Do | Not / exception | Checked by |
|---|---|---|---|
| Server | Bootstrap → mounts; prefixed literal route or route method export observed 2 | — | Agent |
| .vue | Router → main plugins/stores → defineProps, defineEmits, template | Router view observed 1 | Agent |
| `app/**` or `pages/**` | Config → page/layout/route/error → middleware → use client/server | Folder view 1; server export + calling form 3, no invented method/path | Agent |
| bin / load timer / shared state and actions | observed 6 / 4 / 10 | — | Agent |
| Exports, schema, props/events, bound handlers, conditional throws/status, redirect/revalidate calls | observed; follow barrel to declaration | Read error middleware before errors | Agent |
| Unresolved variable handlers/events, instance methods, dynamic import/component, provide/inject/context, global event, middleware order, guard navigation | inferred | — | Agent |
| Watcher/effect order, rewrite, cache/revalidation result, resulting display, uncaught error UI, form retention on error, DB read every request | needs_runtime | revalidatePath/Tag: 다시 검증하도록 요청합니다 | Agent |
| child_process / server render lookup / tabs / browser storage / ORM | [Boundary test](../connections.md) / view input load / split per [unit rules](../analysis.md#doc-units) / own state / schema names | No model variable guesses | Agent |
