# C#

Read `.sln`, `.csproj` → Program (injection, routes, hosted services) → each window's `.Designer.cs`.

| Case | Do | Not / exception | Checked by |
|---|---|---|---|
| Attribute + class prefix; registered service/timer; window with designer | observed 2; 4; 7 | Profile screen route: 8 | Agent |
| Signature, `+=` with read handler, constant routine call and added parameters | observed | Include ref/out outputs | Agent |
| Interface/virtual/variable delegate | inferred; name unread wiring | Unless resolved | Agent |
| Reflection/dynamic/built routine name | unknown | Unless resolved | Agent |
| Hidden behavior | Read all partials, base, global exception handler before errors and build symbols for `#if` | Check ambient transactions too | Agent |
| Framed serial/device stream | [api](../connections.md) | Port setup utility is helper | Agent |
