# Python reading notes

What to read first, what counts as confirmed and what stays a candidate in Python sources. Read this when the project's manifests include `pyproject.toml`, `setup.cfg` or `requirements.txt`. The shared rules are in [contract](../contract.md#reading-rules).

Read first: `pyproject.toml` (`scripts`), then the app creation and router registration, then `__init__` and `__all__` of each package.

| The source shows | Record as |
|---|---|
| A decorator with a literal path | `observed`, kind 2 |
| A `scripts` entry of the manifest | `observed`, kind 6, key is the declared name |
| A name in `__all__` or re-exported by `__init__` | `observed`, kind 9 |
| A signature; the fields of a model class | `observed` |
| A `raise` and its condition | `observed` |
| A `with` block that opens a transaction | `observed` |
| A decorator whose body you did not read | `inferred`: it can change inputs, outputs and errors |
| `getattr` or a dict dispatch whose key comes from a literal table you read, with one target per key | `observed` |
| `getattr`, a dispatch through a dict, `*args` and `**kwargs` passed on, a wildcard import | `inferred`, or `unknown` when the target is built at run time |
| A receiver re-assigned inside a loop | `inferred` |

## Traps

- A default value is computed once, when the function is defined.
- A member whose name starts with `_` is not a doc unit. It becomes a `routine` only through [doc units](../analysis.md#doc-units) rule 3.
- A framework exception handler turns an exception into the response the caller sees. Read it before writing **제한 및 오류**.
- A function with `yield` returns its results one at a time. Write what each step yields and when it stops.
