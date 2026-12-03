# JavaScript and TypeScript reading notes

What to read first, what counts as confirmed and what stays a candidate in JavaScript and TypeScript sources, on a server or in a browser. Read this when the project's manifests include `package.json`. The shared rules are in [contract](../contract.md#reading-rules).

Read first: `package.json` (`main`, `bin`, `exports`), the path aliases in `tsconfig`, then the part that matches the project.

| Part | Read first |
|---|---|
| Server | The server bootstrap and each router mount |
| Single-file components (`.vue`) | The router table, `main` (plugins, stores), then `defineProps`, `defineEmits` and the template of each file |
| File-routed app (`app/**`, `pages/**`) | The framework config, then `page`, `layout`, `route` and `error` files, `middleware`, and the `"use client"` and `"use server"` marks |

| The source shows | Record as |
|---|---|
| A literal path joined with its mount prefix; a method export of a `route` file | `observed`, kind 2 |
| A router record that maps a path to a component; a `page` file, whose folder sets the path | `observed`, kind 1 |
| A `"use server"` export and the form that calls it | `observed`, kind 3. Never invent a method or a path for it. |
| A `bin` entry; a timer set while a module loads | `observed`, kind 6; kind 4 |
| A store's state and actions; a function that holds state for several components | `observed`, kind 10 |
| An exported signature, schema fields, property and event declarations, a template event bound to a handler | `observed` |
| A `throw` or a status code with its condition; a `redirect` or `revalidate` call | `observed` |
| A handler passed in a variable, an instance method, a callback or event whose name is a variable, a dynamic import or component | `inferred` |
| `provide` and `inject`, a context value's origin, a global event, middleware order you did not read, a route guard's navigation | `inferred` |
| The order of watchers and effects, a middleware rewrite, a cache or revalidation result | `needs_runtime` |

- Write a `revalidatePath` or `revalidateTag` call as "다시 검증하도록 요청합니다". What the screen shows afterwards, the screen an uncaught exception shows, whether a form keeps its values after an action error, and whether a page reads the database on every request are `needs_runtime`.

## Traps

- An error middleware builds the response the caller sees. Read it before writing **제한 및 오류**.
- A barrel file re-exports a name. Follow it to the declaring file before citing it.
- A `child_process` call is a `process` connection only when it starts a separately installed program: see [links](../links.md#connection-docs).
- A lookup inside a server-rendered component is an input load of that page, not a separate unit.
- Tabs are views only where the controls differ. Browser storage is the program's own state.
- An ORM's table and column names come from its schema declaration, never from the model's variable name.
