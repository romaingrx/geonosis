# Effect replacements

| Goal                                 | Mechanism                                     |
| ------------------------------------ | --------------------------------------------- |
| Compute a value from props/state     | Compute during render                         |
| Fetch server data                    | Query options and TanStack Query              |
| React to a click or submit           | Event handler                                 |
| Reset local state for another record | Stable record key                             |
| Subscribe to external state          | Existing store hook or `useSyncExternalStore` |
| Work with a DOM node                 | Ref callback where suitable                   |
| Synchronize an external system       | Small named hook with explicit lifetime       |

Read existing hooks in `packages/ui/src/hooks/` before creating another timer, listener, object URL, or lifecycle hook.
Choose dependencies from the actual synchronization requirement.
Do not add a large object dependency merely because it contains one primitive the hook reads.

Do not replace one effect with a named hook that still copies server state into local state.
Do not synchronize a form's edited values after each refetch.
Do not trigger a mutation because a derived flag became true when the user event already identifies the action.

A genuine effect must clean up listeners, timers, subscriptions, or resources it creates.
Explain the external-system reason for a local lint suppression.
Keep the suppression narrow and compatible with unused-suppression checks.

Test mount/unmount and changed-dependency behavior when lifetime matters.
A strict-mode remount must not duplicate a subscription or produce a second irreversible operation.
