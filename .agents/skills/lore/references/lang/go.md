# Go

Read `go.mod` → `cmd/*/main.go` → router groups and commands.

| Case | Do | Not / exception | Checked by |
|---|---|---|---|
| Group-prefixed path / command or cmd main / signature | observed 2 / 6 / `(*T).Method` → `T.Method` | — | Agent |
| Non-nil error | Record condition and received return after middleware under 제한 및 오류 | Not exception; note ignored `_ =` | Agent |
| defer, executed literal query, Begin/Commit/Rollback, imported init registration | observed | Verify import from main | Agent |
| Unwired interface/function value, uncertain build tag/import | inferred; name gap | Goroutine order needs_runtime | Agent |
| Generated file | Cite declaration | Generator in 개발 참고 | Agent |
