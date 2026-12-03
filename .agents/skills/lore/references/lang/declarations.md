# Declaration file reading notes

What a declaration file proves and what it does not. Read this when the project holds an API description (OpenAPI), a messaging description (AsyncAPI), a route table, a schedule definition or DDL files. The shared rules are in [contract](../contract.md#reading-rules).

Read first: the declaration file, then the registration that binds it to code.

| The source shows | Record as |
|---|---|
| A `paths` entry of an API description | `observed` as declared, kind 2 once you read the handler it binds to |
| A `subscribe` entry of a messaging description | `observed` as declared, kind 5 once you read the consumer |
| Declared input and output fields | `observed`. Write "선언됨" in the claim. |
| A declared schedule expression | `observed` as declared, kind 4 |
| A `CREATE TABLE` or `CREATE INDEX` statement in a DDL file or a migration | `observed` as declared. It is an allowed source for a [schema import](../links.md#schema-import). |
| The link from a declaration to its implementation, before you read the registration | `inferred` |
| The schedule actually deployed; the schema actually applied | `unknown`, with `open` naming the deployment or the database to check |

## Traps

- A declaration is not evidence that the code runs, or that it is deployed.
- A settings file gives names only. Never copy a value, an address or a credential from it.
- When the declaration and the code disagree, write what the code does and record the difference as a finding.
