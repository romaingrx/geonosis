# 0004: Start with Anthropic models, and stay free to use any model and harness

Status: replaced by [0006](0006-one-interface-for-every-provider.md).

## Context

A harness is the program that drives a model, such as Claude Code. Models and
harnesses change every few months. Geonosis should last for years, and it should
be able to compare them.

## Decision

Use API keys, and only Anthropic models for now. It must stay easy to use any
model or harness. There is no spending limit.

## Alternatives

- **Build on one harness.** Its own features, such as pushing an event into a
  live session, would save work. They would also tie the design to it.
- **Support several providers from the start.** It would prove the boundary, but
  costs work before the first change has landed.

## Consequences

- The core never names a model or a harness. The choice is a setting.
- Instructions and tools for agents do not rely on a feature of one harness.
- With one provider, the agent that builds and the agent that reviews may share
  some blind spots.
- No spending limit stops an expensive run, so its cost must be visible.
