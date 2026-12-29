# 0008: We write the authorization rule ourselves, with standard names

Status: accepted by Romain, December 2026.

## Context

One rule decides what people, apps and runs may do. It needs roles (RBAC) and
facts about the thing itself, such as who holds a claim (ABAC). It will grow
with outside apps and more roles. Engines such as Cedar and Casbin do this too.

## Decision

- The rule is Rust code in the kernel, and has no input or output.
- Its words follow the OpenID Authorization API (AuthZEN): someone asks for an
  action on a resource. Whoever asks is the principal, as in Cedar, because the
  history already has a subject.
- A principal is a person, an app that acts for a person, or a run. An app that
  acts for itself would be one more kind, with its own permissions and no role.
- A role gives actions, on anything or only on what is one's own. An app
  or a run never gets more than the role of its person.
- Sign-in proves who the caller is, and never decides what they may do.
- The server loads the facts, the kernel decides, and a change that was not
  authorized cannot be saved.

## Alternatives

- **Cedar.** The best engine for our case, with policies in one file and the
  reason for each answer. But a wrong name in a policy fails only in a test, it
  adds many packages, and lists would still need our own SQL.
- **A separate server, such as OpenFGA.** Then roles live in a second place that
  has to agree with Postgres.

## Consequences

- A new action does not compile until the rule says how far each role gets with it,
  and which kinds of principal may ask for it. A new kind of principal does not
  compile until the rule covers it.
- Roles that customers define, or policies that they write, need data and not
  code. That is the time to look at Cedar again. It would replace the rule, and
  not the services that ask it.
