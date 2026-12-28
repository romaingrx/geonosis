# Separate repos, private at the start

Decided by Romain. Recorded on 28 December 2026.

## Context

The product, the test language Poggle and its hidden checks need a place.

## Decision

The repos are separate from Romain's other projects and start private. Two
repos for step 0 are fine.

## Consequences

- `poggle` and `poggle-checks` stay private. Builders never get access to
  `poggle-checks`.
- `geonosis` may become public later, when its protections are ready. That
  switch is a separate decision of Romain, with its own file.
