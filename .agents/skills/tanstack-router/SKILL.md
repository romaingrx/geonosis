---
name: tanstack-router
description: Implements file routes, loaders, guards, breadcrumbs, search state, and selected router subscriptions. Use for navigation behavior or route-level rendering.
---

# TanStack Router

Use the existing file-based route tree under `apps/web/src/routes/`.
Read `src/router.tsx` and the relevant route before adding a pattern.
Use generated route types. Never edit `routeTree.gen.ts` by hand.

## Destinations

Use typed `Link`, `navigate`, and `linkOptions` destinations.
Keep path parameters separate from search state.
Do not duplicate a destination string in several feature helpers when one typed definition serves them.
A shared UI component accepts navigation through props instead of importing the application router.

## Guards

Keep the sign-in guard in one place, on the parent of all protected routes.
Load the required session before a protected page reads its data.
Validate return destinations through the shared safe-redirect helper.
A frontend guard improves navigation; permissions on the server still protect the data.

## Loaders and queries

Use one logic query-options factory from the loader and the component.
Use `queryClient.query` with `staleTime: "static"` when navigation needs the data available before render.
Keep independent required queries parallel.
Do not fetch an unparameterized list in a layout and a parameterized list again in its index route.
Choose loader dependencies from the values the loader actually uses.
A filter/search change must produce the intended query key and data request.

## Search state

Validate search through a typed schema.
Keep the conversion to API parameters in one place instead of duplicating it in the page and loader.
Use replace history for rapid search or filter updates unless distinct back-button entries are required.
Use push history for meaningful navigation destinations.
Reset pagination when a search/filter changes the result set.
Preserve unrelated search state only when the target route supports it.

## Subscriptions and UI

Use a `select` function with `useRouterState` and `useMatches` when a component needs a subset.
Subscribe to primitives or stable derived values instead of the entire router state.
Do not rerender application chrome for every search character if it only reads the route ID.

Keep pending and error components at the boundary that owns the data failure.
Do not swallow a thrown error into a successful empty screen.
Use shared layout and value primitives for breadcrumbs and page titles.

## Generated routes

Generate the route tree again after adding or moving route files.
Include `routeTree.gen.ts` with the source route changes.
Keep development-only routes behind a runtime development guard if they are added.
Do not hide route modules from generation to avoid type errors.

Test direct navigation, browser back/forward, invalid search input, safe redirects, and the loader/query-key relationship.
