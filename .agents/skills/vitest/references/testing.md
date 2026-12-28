# Test infrastructure

Read the affected package's `vitest.config.ts` and `tests/setup.ts` before changing global setup.
Shared worker configuration lives in `packages/vitest-config`.
Keep DOM-only polyfills in the browser test environment.
Do not make pure logic tests depend on the entire application provider tree.

## Fixtures

Use deterministic typed fixtures with `Partial<T>` overrides when that shape improves test clarity.
Keep IDs valid for the generated contract.

A fixture must contain fields the real API promises.
Avoid a whole-response snapshot when a focused assertion proves the behavior.
Use several explicit scenarios instead of a universal fixture with many hidden defaults.

## HTTP fixtures

Use package helpers for handler setup and reset.
Fail unhandled requests and contract mismatches.
Validate generated response schemas where a fixture represents a real endpoint response.
Do not route a malformed response through a broad cast to keep a test passing.

## Isolation

Reset handlers between tests.
Restore mocks, timers, and changed globals.
Clear only the state the test owns.
A passing test run in isolation must also pass with the package suite.
Do not depend on another test's command registration, identity, query data, or module import order.

## Regression tests

A regression test must fail for the defect it claims to preserve.
Observe that failure before making the implementation fix when a cheap focused target exists.
Use a minimal input that reaches the real failure path.
Do not prove only that a mock returns the value the test programmed into it.
