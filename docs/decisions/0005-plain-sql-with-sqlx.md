# 0005: Write plain SQL with sqlx, and no object mapper

Status: accepted by Romain, December 2026.

## Context

The rules of Geonosis depend on what Postgres does in one transaction: one claim
wins, one landing for each repo, and a state is never saved without its history.
The logic around the objects should be written once.

## Decision

Use sqlx with written queries that the compiler checks against the real schema.
Each object has one typed model with its own id type, and one place for its SQL.
The parts that every object needs are shared: ids, pages, errors, and saving a
change together with its history.

## Alternatives

- **SeaORM.** Less code for simple reads and writes. The queries that matter here
  need locks, conditions and constraints, which would be raw SQL anyway, and its
  models would be a second description of the schema.
- **One generic store for every object.** Little code at first. The objects
  differ in what they may do, so it would fill with exceptions.

## Consequences

- Simple queries are written out, also when they look alike.
- The build needs the saved query data, or a database.
- The strictest rules live in the schema, so they hold for any code.
- Only Postgres works.
