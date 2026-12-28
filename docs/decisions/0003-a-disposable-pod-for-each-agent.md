# A disposable pod for each agent

Decided by Romain. Recorded on 28 December 2026.

## Context

Agents work at the same time and must not disturb each other.

## Decision

Each agent gets a disposable pod with its own working copy of the code. Pods
run on k3s.

## Consequences

- Work that must survive leaves the pod before it ends.
- The machine needs k3s before the first agent can run on it.
