# Architecture decisions

An ADR records a technical choice about the product, for someone who later asks
"why is it built like this?"

## What earns an ADR

All three must be true:

1. It shapes the product's architecture, data, security or main technology.
2. Going back later would be costly.
3. There is a real alternative that someone could propose again.

Everything else goes where people already look: a rule for the code in
`AGENTS.md` or, better, in a check; a rule for the work in
[workflow.md](../workflow.md); a choice inside one change in its pull request;
what the product should do, or an open question, in the issue that builds it.
When several small choices serve one purpose, write one ADR.

## How to write one

Name the file `<number>-<choice>.md`, with these parts: status, context,
decision, alternatives and consequences. Record a decision only after Romain
made it. Leave out what is only proposed and how the code works today, because
both change.

An accepted ADR is not rewritten. A new one replaces it, and both link to each
other. Only the status and the links of the old one change.
