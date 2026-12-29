# UI primitives (`@geonosis/ui`)

## Add a shadcn primitive

`pnpm dlx shadcn@latest add <component>` writes the primitive into `src/ui/`.
Convert each `@/` import of the new file to a relative path.
Re-adding an existing primitive overwrites the file and its local edits: read
the diff, and put the local edits back before you commit.

## Where a new file goes

Ask these questions in sequence. Stop at the first "yes".

1. Is it a file that `shadcn add` writes? Put it in `ui/`.
2. Does it belong to forms, the table, or the command registry? Put it in
   `forms/`, `data-table/`, or `commands/`.
3. Does it take one scalar and show it as text, with no state, no context, and
   no interaction? Put it in `value/`.
4. Does it lay out a page or a section: a header, a heading, a metadata row, a
   frame, or an empty, error, or loading state? Put it in `patterns/<name>/`.
5. Otherwise it is a component. Put it in `components/<name>/`. It may hold
   state and read context.

Rules for every folder:

- Give each component and each pattern its own folder with an `index.ts`.
  The folder holds its hook, provider, and sub-components too.
- One folder can hold a family of components that share one context,
  provider, or helper: `inline-edit/` shares `useInlineCommit`, and `status/`
  shares the stage tokens. Without a shared part, each component gets its own
  folder.
- Name a folder after the concept, never after a category. Do not add
  `inputs/`, `pickers/`, `layout/`, or `feedback/`.
- Keep wire types and domain vocabulary out of the package. A dispatcher that
  reads a wire shape belongs in `apps/web/src/features/<entity>/`.

Where no type can describe a boundary, an `as never` or `as unknown as T` cast
carries an `assertions` disable comment with a reason.

## Where the conventions live

- Folder rules and import direction: the rules of `oxlint-plugins/`
- Components, tokens, states, value primitives: `ui-design-system` skill
- Forms: `forms` skill
- Tests: `vitest` skill
