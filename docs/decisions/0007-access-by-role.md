# Access by role

Decided by Romain. Recorded on 28 December 2026.

## Context

Agents need access to repos and services, and each extra grant is one more
thing to review.

## Decision

Access follows the role. No piece of work gets a special grant. Admin changes
are written as code and applied after the merge.

## Consequences

- Work that needs more access changes the role, where everyone can see it.
- No agent changes a live setting by hand.
