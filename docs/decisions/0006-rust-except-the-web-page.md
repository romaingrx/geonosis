# Rust, except for the web page

Decided by Romain. Recorded on 28 December 2026.

## Context

Romain's template, Kamino, has a Django API and a React web page.

## Decision

Everything is Rust except the web page. The web page is React and TypeScript,
and reuses the UI components of Kamino.

## Consequences

- The Django backend of Kamino is not used.
- The UI components are copied as source. The other Kamino conventions are
  still a proposal.
