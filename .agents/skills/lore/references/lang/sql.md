# SQL, ORM and drivers

For DB routines or DB access read parameter directions → branches → catalog; ORM models/mappings → schema → migrations.

| Case | Do | Not / exception | Checked by |
|---|---|---|---|
| Static DML targets/columns, directions, conditional literal errors, explicit transactions, mapped names/literal collections | observed | — | Agent |
| Dynamic SQL (sp_executesql, PREPARE, cursor) or variable target | unknown | Unless body bounds all values | Agent |
| Unread trigger/view/synonym, unresolved overload, caller transaction, conditional filter, loop reassignment | inferred | Unless verified | Agent |
| T-SQL | RAISERROR, THROW, TRY/CATCH | Trace each mode | Agent |
| PL/pgSQL or PL/SQL | RAISE, EXCEPTION WHEN, public package signatures | BEGIN block ≠ transaction; no inner docs | Agent |
| MySQL | SIGNAL, DECLARE HANDLER | CONTINUE resumes | Agent |
| Writes/results | Read triggers per written table; name matching event/condition trigger and added effects in unit doc; preserve result order | No temporary write target; `SELECT @v = ...` assignment | Agent |
| ORM | Trace consumption, added joins/cascades; cite [schema origin](../imports.md) | Construction alone doesn't prove execution | Agent |
