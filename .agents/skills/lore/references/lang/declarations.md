# Declarations

Read API (OpenAPI), messaging (AsyncAPI), route, schedule or DDL declaration → binding registration.

| Case | Do | Not / exception | Checked by |
|---|---|---|---|
| paths / subscribe / schedule | observed declarations; mark I/O 선언됨 | Kinds 2/5 after handler/consumer read; in-process schedule 4 | Agent |
| CREATE TABLE/INDEX in DDL or migration | observed declarations for [schema](../imports.md) | — | Agent |
| Unread wiring / actual schedule or schema deployment | inferred binding / unknown with deployment or DB check | Declaration doesn't prove execution | Agent |
| Settings / discrepancy | Names only / follow code and record difference as finding | Never values | Agent |
