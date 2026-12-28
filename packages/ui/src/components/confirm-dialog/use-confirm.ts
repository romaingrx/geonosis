import { createContext, type ReactNode, useCallback, useContext } from "react";

export interface ConfirmOptions {
	title: ReactNode;
	/** The name of the record that the action changes. Omit it when
	 *  the kind of record has no name. `null` is a record whose name is
	 *  empty, and renders `<NoValue />`. */
	subject?: string | null;
	description?: ReactNode;
	confirmLabel?: ReactNode;
	cancelLabel?: ReactNode;
	variant?: "default" | "destructive";
	/** Called on confirm. Optional — callers can either supply a callback
	 *  here ("callback pattern", as in `useConfirmRemove`) or `await`
	 *  the returned Promise ("awaited pattern"). Both are equally
	 *  supported. */
	onConfirm?: () => void;
	/** Called on cancel or dismiss. */
	onCancel?: () => void;
}

export type ConfirmFn = (options: ConfirmOptions) => Promise<boolean>;

export const ConfirmContext = createContext<ConfirmFn | null>(null);

/**
 * Remaining options after defaults are applied: keys already in `D`
 * become optional (overridable), keys not in `D` keep their original
 * requiredness from `ConfirmOptions`.
 */
type RemainingOptions<D extends Partial<ConfirmOptions>> = Omit<
	ConfirmOptions,
	keyof D
> &
	Partial<Pick<ConfirmOptions, keyof D & keyof ConfirmOptions>>;

/**
 * Returns a `confirm(options)` function that opens a confirmation dialog.
 *
 * Pass defaults to bake in reusable style/labels — call-time options
 * merge over them, and TypeScript tracks which keys are already
 * covered so the callback only requires what's left:
 *
 * ```tsx
 * const confirmDelete = useConfirm({ variant: "destructive", confirmLabel: "Delete" });
 * // TS still requires `title` (not in defaults), `onConfirm` stays optional:
 * confirmDelete({ title: "Delete item", onConfirm: () => remove(id) });
 * ```
 *
 * The returned callback's identity depends on `defaults`; inline
 * object literals are fine for one-shot callers (the callback is
 * called immediately) but should be hoisted to module scope or wrapped
 * in `useMemo` if the callback is itself a dependency of further
 * `useCallback` / `useEffect` hooks.
 */
export function useConfirm<const D extends Partial<ConfirmOptions>>(
	defaults?: D,
): (options: RemainingOptions<D>) => Promise<boolean> {
	const rootConfirm = useContext(ConfirmContext);
	if (!rootConfirm) {
		throw new Error("useConfirm must be used within ConfirmProvider");
	}
	// `defaults` is consumed via spread on every call below — callers
	// pass module-stable references (e.g. `{ variant: "destructive" }`
	// inline objects, function refs hoisted via `useCallback`). No
	// memoisation here: a previous JSON.stringify-keyed memo silently
	// dropped function-valued defaults, which became a footgun once
	// callers started passing `onConfirm` as a default.
	return useCallback(
		(options: RemainingOptions<D>) =>
			// oxlint-disable-next-line typescript/no-unsafe-type-assertion -- `RemainingOptions` asks for each option that `defaults` lacks, which a spread of a generic does not show.
			rootConfirm({ ...defaults, ...options } as ConfirmOptions),
		[rootConfirm, defaults],
	);
}
