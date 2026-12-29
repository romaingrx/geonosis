# 0007: People and apps are one kind of actor

Status: accepted by Romain, December 2026.

## Context

People and agents do the same work here, and later other apps join them. The
history, the rights and every new feature, such as a picture or a mention, have
to name whoever acts. Some things need a person: only a person owns an issue or
approves a change.

## Decision

- An actor is a person or an app. Everything that can be either points to an
  actor, and what needs a person points to a person, so Postgres refuses an app.
- An agent is an app. A run is one piece of its work, not an actor. It saves its
  app and the person for whom it works when it is asked for, and keeps both.
- Core is an app too. An account in another system is no actor, so it has no
  rights here. The history keeps its name as text.
- An actor is never deleted, because the history points to it.

## Alternatives

- **A column for the person and one for the app, in each place.** One table
  less, but every place and every new feature then handles both.
- **One table for both, with a column for the kind.** Nothing to join, but then
  Postgres could not refuse an app where only a person will do.
- **An actor for each run.** Then a list of actors fills with pieces of work that
  ended, and the app and the person behind them are harder to find.

## Consequences

- A feature that people and apps share is built once, on the actor.
- To add an actor takes two rows in one transaction.
- When an issue gets another owner because the first one lost access, core stops
  the open runs that work for the first one, and starts them again. When nobody
  can take it, it waits.
