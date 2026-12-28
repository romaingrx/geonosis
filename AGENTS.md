# Geonosis

Read the AGENTS.md of each folder that you change.

## Work

- Do only what the issue asks. List other problems, and leave them alone.
- Choose the smallest solution that meets the need today.
- Search for existing code before you write a helper or a component.
- A change is done when `scripts/check.sh` passes and you have used the
  feature as a person would. Text changes need only the script.
- Stop when it is done. Do not repeat a check that passed on the same code.
- Check what another agent claims against the code. An agent can never
  approve something on behalf of a person.
- Delete replaced code in the same change.

## Code

- Make wrong states impossible to write: enums, not optional fields.
  Match every case by name.
- Fail with a clear error. No empty strings, invented defaults or silent
  fallbacks.
- One subject for each module. `issues` is the example to copy.
- Services own the writes. Routes and the store make no decisions.
- The kernel has no clock, network or database. Pass the time in.
- Never edit a generated file. Run `just generate`.
- Tests live in `tests/`. Test behavior through the public interface.
- Write a comment only for a reason that the code cannot show.

## New rules

Turn a rule into a check, and use the first of these that can hold it:
types, a lint, the walls script, a test, another script. Write it here only
if none of them can.

## Ask a person first

A new dependency, a new part on the map, a change to a gate or a proof,
a migration that loses data, or work outside the issue.

## Where things are

- Decisions: docs/decisions/
- Map: architecture.toml, once the map check exists
- Review rules: REVIEW.md
- How a change moves from issue to merge: docs/workflow.md
- Skills: .agents/skills/
- Crates, packages and the state of the work: docs/README.md
