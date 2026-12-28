# Automated UI gates

## Static checks

The root and package Oxlint configurations own the current enabled rules.
Read their plugin lists and overrides before changing a rule.
A rule can disappear if its plugin is omitted. A custom plugin needs a behavioral rule test.
Keep unused suppression checks enabled.
The formatter owns Tailwind class ordering; do not add a second ordering mechanism.

Design-token, composition, tier, and effect plugins live under `packages/ui/oxlint-plugins/`.
Read the matching plugin tests before adding a rule or exception.
A rule test must fail when its important predicate or visitor is removed.
Do not claim enforcement merely because the plugin loads.

## Component tests

Use real rendered controls and accessible-role queries.
Use the existing axe helper when adding or changing a primitive with an accessibility contract.
A jsdom check cannot prove real browser layout or color contrast.
Test an overlay's open state as well as its trigger.

## Browser tests

Read the Playwright configuration and specs for their exact fixture and viewport scope.
Do not assume the browser suite uses a real server when it intercepts HTTP calls.

Keep browser artifacts useful: include the failing state, console/network failures, and relevant screenshot.
A screenshot without an asserted behavior is visual evidence, not a regression assertion.
Verify actual API persistence and permission failures through server tests or the running application.
