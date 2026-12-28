---
name: forms
description: Builds create and edit forms with generated schemas, shared fields, and typed API errors. Use for field composition, submission, or validation behavior.
---

# Forms

Use the `issues` feature in `apps/web` as the reference.
Reuse shared fields from `@geonosis/ui/forms`.
Keep requests and wire-derived schemas in logic.

## Schema and values

Derive write validation from `@geonosis/api/zod`.
Use `.pick`, `.omit`, or an explicit UI transformation only when the form differs from the wire contract.
Do not hand-author a second request interface.
Keep presentation defaults separate from persisted defaults.
Distinguish a blank input, `null`, an omitted field, and an empty string where the API contract distinguishes them.

## Composition

Use the shared `Form` provider, labeled fields, and submission control.
For a custom render control, use `LabeledField<Values, "fieldName">` to preserve that field's exact value type.
Do not cast a union of all form values into the selected control's type.
A field needs an accessible label and an associated error message.
Use the shared checkbox, switch, number, date, select, and textarea controls before wrapping a raw input.
Use generated enum values and one localized metadata map for repeated choices.
Do not duplicate one enum's labels in its table, filter, and form.

## Submission

Use TanStack Query mutation state.
Disable duplicate submission while pending and show meaningful progress.
Map validation errors through `applyValidationErrorsToForm`.
Show a form-wide error when the error is not a field validation error.
Use the saved server response when updating local defaults or cache data.
Invalidate the relevant query prefix after a successful write.
Do not show success or navigate before the write succeeds.

A create/edit form can share one body when its fields and validation match.
Use a dialog or sheet only when that surface fits the workflow.
Do not recreate a generic entity-form framework for one form.
If an existing shared mutation or form helper serves the feature, use it instead of parallel mechanics.

## Reset and navigation

Reset values deliberately when opening a new record or completing a successful save.
Do not use an effect to overwrite a user's edits whenever a query refreshes.
Preserve unsaved input on a server rejection.
Use the shared navigation guard when leaving a dirty form can lose meaningful work.
Do not claim that a cancel button saves or undoes data unless it does.

## Tests

Test valid submission, visible field validation, field errors from the server, form-wide errors, and pending behavior.
Test edit defaults and reset behavior when the same surface edits another record.
Test with real generated request shapes.
Use SDK mocks when submission arguments are the boundary.
Use HTTP fixtures when the request-to-render contract is the behavior.
Extract the message catalogs again after copy changes and include them.
