# Hook and query tests

Create a QueryClient per test with the shared helper from `@geonosis/logic/testing` when appropriate.
Wrap a rendered hook with only the providers its behavior needs.
A hook test must not silently run real external requests.

Use `renderHook` for reusable hook behavior and a rendered screen for visible interactions.
Use `waitFor` for completed async state changes.
Do not assert success immediately after starting a mutation.
Avoid arbitrary sleeps that do not identify the condition being awaited.

## Query state

Assert the query key when key composition is the behavior.
Verify relevant parameters reach the request and cancellation signal where appropriate.
Verify invalidation targets the intended prefix after a write.
Verify optimistic rollback restores the previous state after rejection.
Verify a removed identity cannot leave visible data in the next identity's cache.

## User interaction

Use `userEvent.setup()` and await interactions.
Query a control by role/name or associated label.
Assert the visible effect, changed state, or submitted contract rather than internal hook call order.
A disabled action test must attempt the action and prove that the write does not occur.

Keep cleanup in the established setup or a local `afterEach` when the package requires it.
Unmounted hooks must release subscriptions, command registrations, and resources they created.
