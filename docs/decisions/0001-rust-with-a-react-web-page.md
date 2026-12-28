# 0001: Rust everywhere, with a React web page

Status: accepted by Romain, December 2026.

## Context

Geonosis decides by itself when code may land, so a wrong state in the core is
expensive. Agents write the code, so mistakes that a compiler or a lint refuses
never reach a reviewer. The server and the command line share the API types.

Romain already has Kamino, a template with a Django API, a React web page and a
library of UI components.

## Decision

Everything is Rust except the web page. The web page is React and TypeScript,
and it reuses the UI components of Kamino.

## Alternatives

- **Keep Kamino's Django backend.** It brings organizations, sessions and
  permissions for free. But the core would still be Rust, and a second backend
  language would split the one core.
- **Rust for the web page too.** Kamino's components, forms and tables would be
  lost.

## Consequences

- Rules live in `crates/kernel` as pure functions, so tests and a model checker
  can call the real code.
- Sign-in, membership and permissions are written again in Rust, in a smaller
  form.
- Two languages meet at the HTTP API. A contract that is written by hand on both
  sides would drift.

## Still open

- The plan proposes to generate the TypeScript client from the Rust types, and
  to copy the UI components as source.
- The plan proposes TypeScript for Pulumi, because its Rust support is
  experimental.
