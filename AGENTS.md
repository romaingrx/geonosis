# Geonosis

Read the AGENTS.md of each folder that you change. docs/README.md says where
everything else is.

## Work

- Do only what the issue asks. List other problems, and leave them alone.
- Choose the smallest solution that meets the need today.
- Search for existing code before you write a helper or a component.
- A change is done when `scripts/check.sh` passes and you have used the
  feature as a person would. Text changes need only the script.
- In a pod without a network, run `scripts/setup.sh`, then
  `scripts/check.sh offline`. CI runs the other checks.
- Stop when it is done. Do not repeat a check that passed on the same code.
- Check what another agent claims against the code. An agent can never
  approve something on behalf of a person.
- Delete replaced code in the same change.

## Code

- Prefer an error at compile time to one at runtime. Give each value its exact
  type, and make wrong states impossible to write: enums, not optional fields.
  Match every case by name.
- Fail with a clear error. No empty strings, invented defaults or silent
  fallbacks.
- One subject for each module, and one reason to change for each part.
  `issues` is the example to copy.
- Write each rule once. Share code when two places must change together, not
  when they only look alike.
- Keep interfaces small. Pass in what the code needs, such as a connection.
- Services own the writes. Routes and the store make no decisions.
- The kernel has no clock, network or database. Pass the time in.
- Never edit a generated file. Run `just generate`.
- Tests live in `tests/`. Test behavior through the public interface.
- Write a comment only for a reason that the code cannot show.

## New rules

Turn a rule into a check, and use the first of these that can hold it:
types, a lint, the walls script, a test, another script. Write it here only
if none of them can.

## Docs

- Each fact has one home. Link to it, do not repeat it.
- Do not write what the code, a check or GitHub already says, or what is only
  planned.
- Change a text in the same pull request as the thing it describes. Delete it
  when nobody needs it.

## Ask a person first

A new dependency, crate, service or outside system, a change to a gate or a
proof, a migration that loses data, or work outside the issue.
