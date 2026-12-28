---
name: verify
description: Runs Geonosis as a user does and shows real output for each criterion of an issue. Use in Prove, before saying that a change works or opening it for review.
---

# Verify

Passing tests show that the tests pass. This skill shows that the product
works.

## Steps

1. Use the exact commit that will be reviewed, with no uncommitted change.
2. Run `scripts/check.sh`.
3. Start the product as a user does. For the server and the command line:

   ```bash
   GEONOSIS_LISTEN=127.0.0.1:<free port> scripts/with-postgres.sh cargo run --package server -- serve
   ```

   The database is empty at each start, so create an issue first:

   ```bash
   curl --silent --fail --json '{"title": "Fold constants"}' http://127.0.0.1:<free port>/api/issues
   ```

   ```bash
   curl --silent --fail http://127.0.0.1:<free port>/api/issues/1 | cargo run --package geo -- show
   ```

   If the server does not start or stops, stop here. Another server on that port would answer
   for other code.

   For the web page, open it in a browser and complete the task from its entry
   point. Then use the `reviewing-ui-changes` skill.
4. For each criterion, do what it says and keep the real output.
5. Try one input that must fail. The error must be clear, and nothing may be
   saved.
6. Stop what you started.

## Report

For each criterion: the command or action, what it showed, and one of shown,
test written but not run, or not met. Then list what you did not try and why.

- Copy output, do not describe it. Remove secrets first.
- "It should work" means that you did not verify it.
- If something fails, report it. Do not change a criterion to fit the result.
