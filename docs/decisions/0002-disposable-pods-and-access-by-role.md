# 0002: Agents run in disposable pods, with access by role

Status: accepted by Romain, December 2026.

## Context

Several agents work at the same time. Each one runs commands that nobody read
first, and reads text from outside that can try to steer it. Two things must
hold: agents cannot disturb each other, and an agent that goes wrong can reach
little.

## Decision

- Each agent gets a disposable pod with its own working copy of the code. Pods
  run on k3s.
- Access follows the role of the agent. No piece of work gets a special grant.
- Admin changes are written as code and applied after the merge.

## Alternatives

- **Git worktrees on one machine.** Cheaper and faster to start, but the agents
  share a machine, a database, ports and caches.
- **Containers that our own code manages.** It avoids Kubernetes, but the core
  would then have to set limits, clean up, and spread work over a second
  machine. k3s does that already.
- **A grant for each piece of work.** More precise, but every grant is one more
  thing for a person to judge. A role is reviewed once, where everyone can see
  it.

## Consequences

- A pod can disappear at any moment, so work that must survive leaves it early.
- Work that needs more access changes its role. That change is reviewed like
  code.
- No agent changes a live setting by hand.
- The machine must run k3s. Memory limits how many agents work at once.

## Still open

- The plan proposes gVisor for isolation, three roles, and a gateway that adds
  the keys on the way out, so that a pod never sees them. None of it has been
  tested yet.
- Kubernetes does not block traffic between a pod and its own machine. The plan
  closes that with a firewall and an escape test.
