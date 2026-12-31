---
name: vitest
description: Writes frontend behavior tests with Vitest, Testing Library, SDK mocks, and typed HTTP fixtures. Use for components, requests, hooks, and query state.
---

# Frontend tests

Test observable behavior and meaningful failure cases.
Use one behavior per test and the cheapest boundary that proves it.
Use real query clients, token state, and React rendering when their transitions are the behavior.

## Package setup

Use the existing package Vitest configuration and shared `@geonosis/vitest-config`.
Use jsdom only for tests that need the DOM, browser storage, or React rendering.
A logic test that needs a browser environment must declare that environment explicitly.
Use each package's `src/testing/` public helpers where available.
Do not import a private fixture of `apps/web` into a reusable package.

Keep fixtures typed against real generated interfaces.
A package test should import public package subpaths for exported behavior.
Use a relative source import only for a deliberately private module.
Read [test infrastructure](references/testing.md) when adding setup or fixture behavior.
Read [hook and query tests](references/react-hooks.md) for async cache transitions.

In `apps/web`, `setupApp` of `tests/app.tsx` opens the app of `main.tsx` on a server that the test controls.
Build an API record with a `make*` factory and an error with `errorResponse`, both from `@geonosis/logic/testing`.
Prepare the state that a test needs in a fixture (`it.extend`) or a hook, not in its body.
Render a component that loads its own code with `renderSuspending` from `@geonosis/ui/testing`.

## Boundary choice

Mock the SDK when the assertion is the request function and its submitted arguments.
Use HTTP interception when the assertion spans URL parameters, client handling, response validation, and rendering.
Do not mock the query factory whose key or cancellation behavior the test claims to verify.
Do not combine a fake success body with an incompatible generated response shape.

The API contract plugin emits operation metadata and validators for HTTP tests.
Use the available contract test helpers so invalid mock responses cannot create false confidence.
An unhandled request must fail the test instead of reaching an external service.

## Async behavior

Create a fresh client for each test with `createTestQueryClient` from `@geonosis/logic/testing`. It never retries,
so test the retry rule with the client of the app.
Wait for visible results after mutations. Success callbacks and React rendering can occur in different cycles.
Clean up rendered trees, clients, handlers, tokens, timers, and browser storage that the test changes.
Do not increase timeouts to conceal an unresolved request or incorrect query key.

## Queries and assertions

Prefer role and accessible name for controls.
Use `within` to scope a table, dialog, or row.
Use text queries for displayed copy, not as a substitute for an accessible control name.
Use test IDs only when no stable semantic boundary identifies the element.
Use `test.each` when the assertion shape is identical and only data varies.

Verify invalid input causes no write, and rejected writes show errors.
Run a focused test first, then affected package tests, lint, and types.

## Generated API mocks

Use operation handlers from `@geonosis/api/msw` for API endpoints.
Use `{ body: response }` for fixed successful responses.
Use a resolver for errors, empty responses, or changing data.
Keep runtime exchange validation enabled; it also checks query parameters and request bodies.
Regenerate handlers with the API contract. Do not edit generated files.
The generator typing patch must stay compatible with its pinned version.
