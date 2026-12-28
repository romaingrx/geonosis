# Anthropic models with API keys

Decided by Romain. Recorded on 28 December 2026.

## Context

Agents need models, and models and harnesses change fast.

## Decision

Use API keys, and all Anthropic models for now. It must stay easy to use any
model or harness. There is no spending limit.

## Consequences

- Nothing in the core may depend on one model or one harness.
- The cost of each run stays visible, because nothing stops it.
