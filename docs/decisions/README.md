# Architecture decisions

An ADR records a technical choice about the product, for someone who later asks
"why is it built like this?"

| Number | Decision |
| --- | --- |
| [0001](0001-rust-with-a-react-web-page.md) | Rust everywhere, with a React web page |
| [0002](0002-disposable-pods-and-access-by-role.md) | Agents run in disposable pods, with access by role |
| [0003](0003-events-through-one-interface.md) | Outside events enter through one small interface |
| [0004](0004-any-model-and-any-harness.md) | Start with Anthropic models, and stay free to use any model and harness |

## What earns an ADR

All three must be true:

1. It shapes the product's architecture, data, security or main technology.
2. Going back later would be costly.
3. There is a real alternative that someone could propose again.

Everything else goes where people already look: a rule for the code in
`AGENTS.md` or, better, in a check; a rule for the work in
[workflow.md](../workflow.md); a choice inside one change in its pull request;
an open question in the issue that it blocks. When several small choices serve
one purpose, write one ADR.

## How to write one

Name the file `<number>-<choice>.md`, with these parts: status, context,
decision, alternatives, consequences, and what is still open. Record a decision
only after Romain made it, and keep a proposal under "Still open".

An accepted ADR is not rewritten. A new one replaces it, and both link to each
other. Only the status and the links of the old one change.
