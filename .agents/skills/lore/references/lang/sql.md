# SQL, ORM and driver reading notes

What to read first, what counts as confirmed and what stays a candidate in SQL routines and in code that reaches a database through an ORM or a driver. Read this when the unit is a DB routine (kind 13) or reads or writes a database. The shared rules are in [contract](../contract.md#reading-rules).

Read first: the routine header (parameters and their direction), then the body branch by branch, then catalog metadata. For an ORM: the model and mapping declarations, the schema file, then the migrations.

| The source shows | Record as |
|---|---|
| The target and columns of static DML; a parameter's direction | `observed` |
| A literal error message and its condition; an explicit transaction statement | `observed` |
| A table and column set by a mapping you read; a literal collection name | `observed` |
| The target of dynamic SQL (`sp_executesql`, `PREPARE`, a cursor variable); a target held in a variable | `unknown` unless every value it can take is in the body |
| A table behind a trigger, a view or a synonym whose definition you did not read; the overload a call selects; the caller's transaction | `inferred` |
| A filter added under a condition; a receiver re-assigned inside a loop | `inferred` |

| Dialect | Errors and handlers | Trap |
|---|---|---|
| T-SQL | `RAISERROR`, `THROW`, `TRY/CATCH` | A mode parameter makes one routine do several jobs. Trace each mode as its own path. |
| PL/pgSQL, PL/SQL | `RAISE`, `EXCEPTION WHEN`, a package's public signatures | `BEGIN` opens a block, not a transaction. An inner subprogram is not a doc unit. |
| MySQL | `SIGNAL`, `DECLARE HANDLER` | A `CONTINUE` handler lets the routine go on after the error. |

## Traps

- A trigger adds writes the statement does not spell. Read the triggers declared on each table the unit writes. When the unit's write matches a trigger's event and condition, name the trigger as the writer of what it adds and describe that effect on the unit's page.
- A temporary table is not a write target. `SELECT @v = ...` is an assignment, not a result set.
- Result sets have an order. Write them in the order the routine returns them.
- An ORM runs a query when the result is read, not where it is built. It also adds joins and cascading deletes the code does not spell.
- A schema declared in source can differ from the deployed database. Say which one you read: [schema import](../links.md#schema-import).
