---
name: react-best-practices
description: Implements React components, query behavior, composition, and bundle control in the Vite SPA. Use for React implementation or rendering review.
---

# React practices

Use React for rendering, TanStack Query for server state, and TanStack Router for navigation.
Keep requests and query-options factories in logic.
Keep connected screens in `apps/web` and reusable presentation in UI.

## Data and waterfalls

Start independent reads together in route loaders or query orchestration.
Use the same query-options factory in the loader and the component.
Do not fetch a second copy under a different key in a layout route.
Forward cancellation signals.
Use event handlers for writes. Do not initiate user-triggered mutations from effects.

## Effects and state

Do not call effect hooks directly for derived state, fetching, or event-driven work.
The `effects/no-direct-effect` lint rule guards direct effects.
Read [effect replacements](references/no-use-effect.md) before adding a synchronization effect.
Keep genuine external synchronization in a narrowly scoped hook with a reason.

Derive render values during render.
Use a stable key to reset a different record's local UI instead of synchronizing old state into new props.
Use functional updates when the next value depends on the previous value.
Use refs for transient values that do not drive rendering.
Subscribe to the specific store value a component needs.
Do not use memoization for a trivial primitive expression.

## Elements and focus

A component reads only its own element, through a ref.
Do not search the page, for example with `document.querySelector`. The `dom/no-element-search` lint rule refuses it.
A part gives its parent what it holds through a prop, a context or a typed handle, such as `usePanelDraft` in the table filters.
An action that a key starts is a command of `@geonosis/ui/commands`. The component takes only `open` and `onOpenChange`.
A search that no ref can replace carries a disable comment with its reason.

## Composition

Prefer children and meaningful slots over many boolean configuration props.
Use named components rather than conditional JSX stored in local variables.
Do not define a component inside another component's render body.
Reuse Base UI composition and render helpers before adding wrapper DOM.
Keep generic UI independent of routes, requests, and domain entities.

## Bundles and loading

Use narrow public imports instead of a package-wide barrel.
Lazy-load a heavy editor, viewer, or optional surface when first paint does not need it.
Keep import paths statically analyzable.
A lazy surface needs a pending state and a visible failure state.
Measure the production build before claiming that a change made it smaller.
Do not add preloads for every route.

## Rendering

Preserve initial loading, refetching, empty, error, and success states.
Use a ternary or explicit return when a falsy value could render `0`.
Keep expensive derived content responsive with a transition or deferred value only when its behavior needs it.
Avoid layout reads followed by writes inside a loop.
Use stable identity for repeated lists and avoid mutating props or cached rows.

Run focused behavior tests, package lint/types, and the production build for import or loading changes.
