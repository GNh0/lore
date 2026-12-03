# Rust reading notes

What to read first, what counts as confirmed and what stays a candidate in Rust sources. Read this when the project's manifests include `Cargo.toml`. The shared rules are in [contract](../contract.md#reading-rules).

Read first: `Cargo.toml` (`[[bin]]`, `[lib]`, features), then `pub` and `mod` in `main.rs` and `lib.rs`, then the router and command registration.

| The source shows | Record as |
|---|---|
| A `[[bin]]` entry; without one, a `src/main.rs` | `observed`, kind 6, key is the declared name or the package name |
| A `pub` item reachable from `lib.rs` | `observed`, kind 9 |
| A `pub` signature | `observed`. Write `Type::method` as `Type.method`. |
| The error type of a `Result` and the message of each variant | `observed` |
| The return a `?` reaches | `observed`, an error path |
| A `serde` field name; a constant limit | `observed` |
| A call through `dyn` or a generic parameter | `inferred` |
| Code a macro generates; code behind `cfg`; FFI | `inferred`, or `unknown` when you cannot read the expansion or the other side |
| The order of tasks | `needs_runtime` |

## Traps

- `?` with a `From` conversion changes the error the caller sees. Read the conversion before quoting a message.
- `unwrap` and `expect` panic. Write a panic as its own row under **제한 및 오류**, apart from returned errors.
- A feature switches code on and off. Name the feature a claim depends on.
