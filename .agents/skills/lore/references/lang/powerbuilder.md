# PowerBuilder reading notes

What to read first, what counts as confirmed and what stays a candidate in PowerBuilder sources. Read this when the project has a `.pbw`, `.pbt` or `.pbl`, or exported PowerBuilder source (`.srw`, `.srd`, `.sru`, `.srm`, `.srf`). The shared rules are in [contract](../contract.md#reading-rules).

## Getting the source

A PBL stores the source of every object as text, next to the compiled code. Read existing text exports first. When only PBLs exist, use the [source reader](../../scripts/pbl-source.mjs). It needs only Node.js, no PowerBuilder runtime, and it never changes the PBL.

```text
node <skill>/scripts/pbl-source.mjs target <target.pbt>                 application object and ordered LibList
node <skill>/scripts/pbl-source.mjs list <library.pbl>                  source object names
node <skill>/scripts/pbl-source.mjs export <library.pbl> <new-folder>   every source object as UTF-8 text
node <skill>/scripts/pbl-source.mjs datawindow <exported.srd>           columns, database columns, keys, update table, retrieve SQL and arguments as JSON
```

- Export into a new folder outside the project. The parent folder must exist.
- The reader takes the UTF-16 `0600` layout. For another layout, use text exports from the IDE or ORCA and follow the `no_source` route for any object still unread.
- A target's `LibList` order decides which library's object wins when two libraries hold the same name.

## Keys and the tree

- Before the first doc, run `lore project set <id> --tree source`. A member of a library then keeps its library in the key, and the wiki follows module → library → object.
- Resolve with the original PBL as `file` and the object name as `member`: `docs_resolve_key({cwd, file: "approval/lib_001.pbl", member: "w_request"})` gives `lib_001/w_request`. Use the returned key as is.
- Only an object stored in a PBL is resolved with the PBL. A database procedure the code calls is a `routine` with `key` set to the procedure name and no `file`, so it never lands under a library.
- Register module folders as [project settings](../project.md#project-settings) says.
- Cite the PBL in ledger `files`, and the object file name with its event or function in `where`. A text export is not a project file.

## Reading order

`.pbt` (application, `LibList`) → the application object's `open` event → the menu or launcher → each window and its controls → the DataWindows the controls use.

| The source shows | Record as |
|---|---|
| A window opened by a menu, a launcher or another window | `observed`, kind 7 under `generic`. Its controls, events and DataWindows go in the window doc. |
| `global type w_x from w_base` | The ancestor's events run first where the child calls `call super::`. Read the ancestor before writing **동작**. |
| A control's `dataobject` and a resolved DataWindow | Run `datawindow` on it. Each column with `dbname` `table.column` is a `field`→`column` link. The `update` table and `key` columns are the write target; the retrieve arguments are `param`s. |
| `Retrieve(...)`, `Update()`, `SetTransObject(SQLCA)`, `COMMIT`, `ROLLBACK` | `observed` reads, writes and transaction boundaries, in the event that calls them. |
| Embedded SQL, `DECLARE ... PROCEDURE FOR`, `EXECUTE` | `observed` reads, writes and routine calls. A procedure called this way is a `routine` link. |
| `OpenWithParm`, `Message.StringParm`, `CloseWithReturn` | `observed` once the sending and receiving sides agree on the fields and their order. A delimited parameter (`a%b%c` split with `f_get_token`) is one input row per token, in order, named by the DataWindow column that receives the value, or `StringParm[n]` when none does; never by a local variable. |
| A global function `f_...` | Read its body before quoting what it returns. |
| `TriggerEvent`, `PostEvent`, `Dynamic`, a window or DataWindow name built at run time, `SetSQLSelect`, `Modify("...retrieve=...")` | `inferred`, or `unknown` when the target is built at run time. A SQL change at run time overrides the DataWindow declaration. |

## Traps

- Code nothing reaches is not a fact: a window function no event calls, a `CHOOSE CASE dwo.name` branch for a column the DataWindow does not have, a call on an object whose `Create` is commented out. Find the caller and check the `.srd` before writing a read, a write or an error row from it.
- A window title or alias comes from the window's `title`, a menu item or the caller that opens it, never from the object name alone.
- An event with no script in the child still runs the ancestor's script.
- `POST` runs after the current event finishes; `TRIGGER` runs at once.
- A DataWindow column without a `table.column` `dbname` is computed or external: never link it to a table.
- `update=yes` on a column only matters when the DataWindow has an `update` table.
