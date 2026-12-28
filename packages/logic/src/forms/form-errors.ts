import type { FieldValues, Path, UseFormReturn } from "react-hook-form";
import { isValidationError } from "../errors";

/**
 * The part of a validation issue that `routeValidationIssues` reads.
 */
export interface RoutableIssue {
	code: string;
	message: string;
	param?: string | null;
}

/**
 * Routing options for `applyValidationErrorsToForm`. The defaults work
 * for any form whose server `param` names line up with its form field
 * paths — only override when the form has a custom shape (login's
 * `identifier` wrapping `email`/`username`, a `code` field that the
 * server calls `key`, …).
 */
export interface ApplyValidationErrorsOpts<TFieldValues extends FieldValues> {
	/**
	 * Map server `param` names to the form's actual field paths. Useful
	 * when one form field stands in for several server params (e.g.
	 * login uses one `identifier` for both `email` and `username`) or
	 * when the server uses a different name (e.g. `key` → `code`).
	 *
	 * Keys are server param names, values are form field paths or
	 * `root.<slot>`. Params not in the map fall back to the param name
	 * itself if it matches a form field, or to `rootKey` otherwise.
	 */
	aliases?: Partial<Record<string, Path<TFieldValues> | `root.${string}`>>;
	/**
	 * When `true`, ignore per-field routing entirely and surface every
	 * issue's message under `rootKey`, joined by spaces. Use this for
	 * forms where the user-facing concept is one unit (login is one
	 * "credentials" unit even though the server returns `param=password`).
	 *
	 * Default `false`.
	 */
	combine?: boolean;
	/**
	 * The `root.<slot>` path the form's error summary banner reads.
	 * Default `"root.serverError"`. Override for forms that need
	 * multiple banner slots (rate-limit banner vs. service-down banner)
	 * on the same form.
	 *
	 * Use `root.<slot>` rather than plain `root` — RHF's `root.*` paths
	 * are auto-cleared on the next submit and can coexist, while a bare
	 * `root` slot is single-use and collides across consumers.
	 */
	rootKey?: `root.${string}`;
	/**
	 * Focus the first errored field after applying. Default `true` for
	 * per-field routing, `false` when `combine: true` (there's no
	 * field-level target to focus).
	 *
	 * Note: `shouldFocus` is a no-op on disabled inputs — if the form
	 * wraps its controls in `<fieldset disabled={pending}>`, the focus
	 * call silently fails. Disable only the submit button, not the
	 * fieldset, to keep this working. See
	 * https://github.com/react-hook-form/react-hook-form/issues/5538.
	 */
	shouldFocus?: boolean;
}

/**
 * Pure result of mapping a single validation issue to a form field.
 * `field` is either a real field path or the synthetic `root.<slot>`
 * form RHF uses for form-level errors.
 */
export interface RoutedIssue {
	field: string;
	type: string;
	message: string;
}

/**
 * Pure routing logic for `applyValidationErrorsToForm`. Decides which
 * field each issue should land on, based on (in order):
 *
 *   1. Explicit `aliases[param]` if present.
 *   2. The `param` itself when it appears in `knownFields`.
 *   3. The longest dotted prefix of `param` in `knownFields`: an issue
 *      at `bodies.fr.content.0.text` lands on `bodies.fr`.
 *   4. `opts.rootKey` (default `"root.serverError"`) as the fallback.
 *
 * The issues that land on one field join into one message, in order:
 * `setError` keeps only the last error of a field.
 *
 * Extracted as a pure function so unit tests can assert the routing
 * matrix without going through react-hook-form's proxy-based
 * `formState` (which doesn't update outside a rendered subscriber).
 * The stateful `applyValidationErrorsToForm` wraps this and feeds the
 * result into `form.setError`.
 */
export function routeValidationIssues(
	issues: ReadonlyArray<RoutableIssue>,
	knownFields: ReadonlySet<string>,
	opts: {
		aliases?: Partial<Record<string, string>>;
		combine?: boolean;
		rootKey?: `root.${string}`;
	} = {},
): RoutedIssue[] {
	const rootKey = opts.rootKey ?? "root.serverError";

	if (opts.combine) {
		if (issues.length === 0) return [];
		return [
			{
				field: rootKey,
				type: issues[0]?.code ?? "validation",
				message: issues.map((i) => i.message).join(" "),
			},
		];
	}

	const byField = new Map<string, RoutedIssue>();
	for (const issue of issues) {
		const param = issue.param ?? undefined;
		const target = param
			? (opts.aliases?.[param] ?? knownPrefix(param, knownFields))
			: undefined;
		const field = target ?? rootKey;
		const prior = byField.get(field);
		byField.set(
			field,
			prior
				? { ...prior, message: `${prior.message} ${issue.message}` }
				: { field, type: issue.code, message: issue.message },
		);
	}
	return [...byField.values()];
}

function knownPrefix(
	param: string,
	knownFields: ReadonlySet<string>,
): string | undefined {
	const parts = param.split(".");
	for (let length = parts.length; length > 0; length -= 1) {
		const prefix = parts.slice(0, length).join(".");
		if (knownFields.has(prefix)) return prefix;
	}
	return undefined;
}

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * The paths that an issue can land on: each top-level field, each key of
 * each item of a list of records, as `variables.0.label`, and each key of a
 * record of records, as `bodies.fr`.
 */
function fieldPaths(values: Record<string, unknown>): Set<string> {
	const paths = new Set<string>();
	for (const [key, value] of Object.entries(values)) {
		paths.add(key);
		if (Array.isArray(value)) {
			value.forEach((item: unknown, index) => {
				if (!isRecord(item)) return;
				for (const itemKey of Object.keys(item)) {
					paths.add(`${key}.${index}.${itemKey}`);
				}
			});
		} else if (
			isRecord(value) &&
			Object.values(value).every((item) => isRecord(item))
		) {
			for (const itemKey of Object.keys(value)) {
				paths.add(`${key}.${itemKey}`);
			}
		}
	}
	return paths;
}

/**
 * The fields that can show an error: each registered field, and each path of
 * the values without a registered field under it. With an input for
 * `address.city` only, `address` shows nothing.
 */
function targetFields<TFieldValues extends FieldValues>(
	form: Pick<UseFormReturn<TFieldValues>, "control" | "getValues">,
): Set<string> {
	// oxlint-disable-next-line no-underscore-dangle -- React Hook Form has no public list of its fields.
	const { mount, array } = form.control._names;
	const registered = new Set<string>([...mount, ...array]);
	const shown = [...fieldPaths(form.getValues())].filter(
		(path) => ![...mount].some((name) => name.startsWith(`${path}.`)),
	);
	return new Set([...shown, ...registered]);
}

/**
 * Route a validation error's issues into `react-hook-form` field
 * errors. Returns `true` when `error` was a validation error and
 * was applied, `false` for any other error type — call sites can
 * use the return value to decide whether to fall through to a
 * generic banner.
 */
export function applyValidationErrorsToForm<TFieldValues extends FieldValues>(
	error: unknown,
	form: Pick<UseFormReturn<TFieldValues>, "control" | "getValues" | "setError">,
	opts: ApplyValidationErrorsOpts<TFieldValues> = {},
): boolean {
	if (!isValidationError(error)) return false;

	const knownFields = targetFields(form);
	const rootKey = opts.rootKey ?? "root.serverError";
	const routed = routeValidationIssues(error.body.errors, knownFields, {
		aliases: opts.aliases,
		combine: opts.combine,
		rootKey,
	});

	// Per-field focus: default on for per-field routing, off for combine.
	// Only the first call gets focus so multiple field errors don't fight.
	const shouldFocusBase = opts.shouldFocus ?? !opts.combine;
	let focusConsumed = false;

	for (const { field, type, message } of routed) {
		const isRootSlot = field.startsWith("root.");
		const shouldFocus = shouldFocusBase && !focusConsumed && !isRootSlot;
		if (shouldFocus) focusConsumed = true;
		form.setError(
			// oxlint-disable-next-line typescript/no-unsafe-type-assertion -- `routeValidationIssues` gives a known field, an alias or a `root` slot.
			field as Parameters<typeof form.setError>[0],
			{ type, message },
			{ shouldFocus },
		);
	}
	return true;
}
