# Python

Read `pyproject.toml` scripts, `setup.cfg` or `requirements.txt` → app/router → package `__init__`, `__all__`.

| Case | Do | Not / exception | Checked by |
|---|---|---|---|
| Literal decorator path / script / public re-export | observed 2 / 6 (declared name) / 9 | Private `_` members only via [rule 3](../analysis.md#doc-units) | Agent |
| Signature/model fields, conditional raise, transaction with, literal getattr/dict table unique per key | observed | Unread decorator effects on inputs/results/errors inferred | Agent |
| Other dispatch, forwarded `*args`/`**kwargs`, wildcard import, loop reassignment | inferred | Runtime-built target unknown | Agent |
| Defaults / errors / yield | Evaluate once at definition / read framework handler / give each value and stop condition | — | Agent |
