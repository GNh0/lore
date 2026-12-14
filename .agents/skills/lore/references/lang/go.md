# Go reading notes

What to read first, what counts as confirmed and what stays a candidate in Go sources. Read this when the project's manifests include `go.mod`. The shared rules are in [contract](../contract.md#reading-rules).

Read first: `go.mod`, then each `cmd/*/main.go`, then the router groups and the command registration.

| The source shows | Record as |
|---|---|
| A path joined with its group prefix | `observed`, kind 2 |
| A registered command; a `main` package under `cmd/` | `observed`, kind 6 |
| A signature | `observed`. Write `(*T).Method` as `T.Method`. |
| A non-`nil` `error` return and its condition | `observed`, an error path |
| A `defer`; a literal query; `Begin`, `Commit` and `Rollback`; an `init` registration in a package the `main` you read imports | `observed` |
| A call through an interface before you read the wiring; a function value | `inferred` |
| Code behind a build tag; an `init` function whose import you did not find | `inferred`: name the tag or the missing import |
| The order of goroutines | `needs_runtime` |

## Traps

- An error is a return slot, not an exception. Write each one under **제한 및 오류** with the value the caller receives.
- Middleware turns an error into a status code. Read it before writing the response.
- A dropped error (`_ =`) means the failure is not reported. Write that.
- A generated file is the declaration. Cite it, and name its generator under **개발 참고**.
