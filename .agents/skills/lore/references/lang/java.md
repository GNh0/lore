# Java

Read `pom.xml`/`build.gradle` → boot → setting keys → controller, schedule and listener annotations.

| Case | Do | Not / exception | Checked by |
|---|---|---|---|
| Class-prefixed method / schedule / listener | observed 2 / 4 / 5 | — | Agent |
| DTO fields/validation, mapped throw, mapper XML bound to interface method | observed declarations | Check validation trigger | Agent |
| Unconfirmed injection, aspect, conditional bean, reflection, overload, method-derived query | inferred; name missing implementation | unknown if no readable candidate | Agent |
| `@Transactional` | Check actual boundary | Self-call can bypass proxy | Agent |
| Generated declarations / profile settings | Read generator input / key names | No profile values | Agent |
