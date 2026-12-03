# Java reading notes

What to read first, what counts as confirmed and what stays a candidate in Java sources. Read this when the project's manifests include `pom.xml` or `build.gradle`. The shared rules are in [contract](../contract.md#reading-rules).

Read first: `pom.xml` or `build.gradle`, then the boot class, the names of the setting keys, then the controller, schedule and listener annotations.

| The source shows | Record as |
|---|---|
| A method path joined with its class prefix | `observed`, kind 2 |
| A schedule annotation; a listener annotation | `observed`, kind 4; kind 5 |
| The fields of a DTO and their validation annotations | `observed` as declared. Run-time checking is confirmed only after you read where validation is triggered. |
| A `throw`, and the exception mapping you read | `observed` |
| A mapper XML statement matched to its interface method | `observed` |
| An interface call resolved by injection | `inferred`: name the implementation you did not confirm |
| An aspect, a conditional bean, reflection, an overload you could not select | `inferred`, or `unknown` when no candidate is readable |
| A query the framework builds from a method name | `inferred`: the statement is not in the source |

## Traps

- `@Transactional` is a declaration only. A call from inside the same class bypasses it.
- Generated code holds declarations the source tree does not show. Read the generator's input.
- Settings differ per profile. Write the key name and never one profile's value.
