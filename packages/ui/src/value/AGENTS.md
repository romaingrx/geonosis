# Value primitives

Type-agnostic display primitives for values — table cells, filter pills, KPI
tiles, detail panels. Every primitive owns the null fallback to `<NoValue />`;
the scalar ones (`<FloatValue>`, `<IntValue>`, `<BoolValue>`, `<Duration>`)
also own their formatter and `tabular-nums`.

Primitives here take a **scalar**, never a wire type. `<MoneyValue>` takes an
amount, not an invoice. Code that reads a wire shape, picks between primitives,
or resolves domain vocabulary is a dispatcher and belongs in
`apps/web/`.

`value/` is tier 1. A primitive holds no state, reads no context, and has no
interaction. A display that needs one of these is a component in
`components/<name>/`.

The `ui-design-system` skill says when to use each primitive
(`references/value-primitives.md`).
