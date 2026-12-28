# 0004: Start with Anthropic models, and stay free to use any model and harness

Status: accepted by Romain, December 2026.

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
- Instructions for agents are plain Markdown, and their tools are commands, so
  another harness can use them.
- The harness is one of the few places where a trait is right from the start,
  because the tests use a fake one.
- With one provider, the agent that builds and the agent that reviews may share
  some blind spots.
- Nothing stops an expensive run, so its cost must be visible.

## Still open

- The plan proposes to drive every harness through the Agent Client Protocol,
  with Claude Code as the default. Opening sessions was tested, a real task was
  not.
