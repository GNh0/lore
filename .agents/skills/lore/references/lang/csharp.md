# C# reading notes

What to read first, what counts as confirmed and what stays a candidate in C# sources. Read this when the project's manifests include a `.sln` or `.csproj` file. The shared rules are in [contract](../contract.md#reading-rules).

Read first: `.sln` and `.csproj`, then the registrations in `Program` (dependency injection, routes, hosted services), then the `.Designer.cs` file of each window.

| The source shows | Record as |
|---|---|
| A route declared with an attribute, joined with the class prefix | `observed`, kind 2 |
| A hosted service or a timer registered in `Program` | `observed`, kind 4 |
| A window class with a `.Designer.cs` file | `observed`, kind 7; kind 8 when the profile has a screen route |
| A signature. `ref` and `out` parameters are outputs. | `observed` |
| An event wired with `+=` to a handler you read | `observed` |
| A routine called by a constant name, and each parameter added to the call | `observed` |
| A call through an interface or a virtual member; a delegate passed in a variable | `inferred`: name the registration or assignment you did not read |
| Reflection, `dynamic`, a call wrapper that builds the routine name | `unknown` |

## Traps

- A `partial` class or an inherited form holds behavior the opened file does not show. Read every part and the base class.
- A global exception handler builds the response or the message. Read it before writing **제한 및 오류**.
- An ambient transaction wraps calls that show no transaction statement.
- Code under `#if` can be off in the shipped build. Read the build symbols before using it.
- A serial or device port opened as a stream and spoken to in request and response frames is one `api` connection. A system utility started only to set the port up is a helper, not a `process` connection.
