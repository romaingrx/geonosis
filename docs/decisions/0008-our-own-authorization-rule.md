# 0008: We write the authorization rule ourselves, with standard names

Status: accepted by Romain, December 2026.

## Context

One rule decides what people, apps and runs may do. It needs roles (RBAC) and
facts about the thing itself, such as who holds a claim (ABAC). It will grow
with outside apps and more roles. Engines such as Cedar and Casbin do this too.

## Decision

- The rule is Rust code in the kernel, and has no input or output.
- Its words come from the OpenID Authorization API (AuthZEN): a principal asks
  for an action on a resource. The channel is the context of the request.
- A role gives actions, on anything or only on what is one's own. A channel can
  only take actions away.
- The server loads the facts, the kernel decides, and a change that was not
  authorized cannot be saved.

## Alternatives

- **Cedar.** The best engine for our case, with policies in one file and the
  reason for each answer. But a wrong name in a policy fails only in a test, it
  adds many packages, and lists would still need our own SQL.
- **A separate server, such as OpenFGA.** Then roles live in a second place that
  has to agree with Postgres.

## Consequences

- A new action does not compile until each role and channel says yes or no.
- Roles that customers define, or policies that they write, need data and not
  code. That is the time to look at Cedar again. It would replace the rule, and
  not the services that ask it.
