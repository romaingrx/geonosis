# Events start with GitHub and a clock

Decided by Romain. Recorded on 28 December 2026.

## Context

The product must react to things that happen outside it, from more sources over
time.

## Decision

Start with two sources, GitHub and a clock, in plain Rust. They sit behind a
clean interface that follows SOLID.

## Consequences

- A new source is a new implementation and changes no existing one.
- The details of the interface are still a proposal in the plan.
