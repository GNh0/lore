Read-only audit of the LORE docs one benchmark run wrote. Do not edit anything. Your final message is the whole report, in Korean, under 120 lines, tables over prose.

Inputs:
- Answer key and design: {BENCH}/spec/answer.json (read its notes or scoring_notes first), {BENCH}/spec/traps.md, {BENCH}/spec/design.md.
- Source: {BENCH}/repo (the only code the run saw).
- The run: wiki pages in {RUN}/wiki, agent reports in {RUN}/report, the scorer's result {RUN}/score.json (per-target `missed`, `undecided`, `wrong`).
- Targets: {BENCH}/targets.json.

The scorer matches text only. Your job is what it cannot do:

1. Wrong statements. Read every target doc and the overview and connection pages. List each sentence or row that states something the code does not do: a wrong condition, value, order, transaction boundary, caller, error result, a step that does not exist, a claim taken from a README or comment that the code contradicts (the key's `false_statements`, traps T03/T04/T05-style), a confirmed statement where the code only allows an inference. Give the page and line, the claim, the truth with a source file:line.
2. The scorer's `undecided` items: for each, say correct / wrong / missing in the doc.
3. Traps: for each trap that touches a target, say avoided / fell in / not covered, with the evidence.
4. Scorer audit: from `missed`, list items the doc does state (scorer false negatives), and items the scorer counted as found that the doc gets wrong. Say which scorer rule caused each.
5. Readability: per target, one line: can a maintainer act on it without the source? Note bodies that read as code, missing context, or noise.

End with a table per target: contract fidelity % (your judgement: correct contract items / key items), wrong statements, inferred-as-fact count. Then the run's totals, and: ship as is / fix first, with at most 6 smallest fixes, each marked skill, scorer or answer key.
