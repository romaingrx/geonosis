# 0003: Outside events enter through one small interface

Status: accepted by Romain, December 2026.

## Context

Work starts from things that happen outside Geonosis: a push, a failed check, a
time of day, later an alert. The number of sources will grow for years, and the
core should not change for each one.

## Decision

Start with two sources, GitHub and a clock, in plain Rust. They sit behind a
clean interface that follows SOLID: a new source is a new implementation, and
the code that receives events does not change.

## Alternatives

- **A message bus.** It suits many services that talk to each other. Geonosis is
  one program, so a bus would be one more thing to run and repair. Romain turned
  it down for now.
- **A workflow engine.** Also turned down for now: a tool is added only when it
  solves a problem that we have.
- **Calls to GitHub directly from the core.** The quickest start, but each new
  source would then change the core.

## Consequences

- The code that receives events never names a source.
- What differs between sources is hidden behind the interface, so the interface
  must be right before the second source is built.
- Adding a source needs a new build. That is fine while there are few.
