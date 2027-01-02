import { t } from "@lingui/core/macro";
import type { FieldValues, UseFormReturn } from "react-hook-form";
import { useConfirm } from "../components/confirm-dialog";
import { NavigationBlocker } from "./navigation-blocker";

export function FormNavigationGuard<
	TFieldValues extends FieldValues,
	TTransformedValues,
>({
	form,
	isDirtyOverride,
}: {
	form: UseFormReturn<TFieldValues, unknown, TTransformedValues>;
	isDirtyOverride: boolean;
}) {
	// `formState` keeps the value of the last render, and a save can reset the
	// form and navigate before React renders again. `_getDirty()` compares the
	// current values with the defaults at the time of the call.
	return (
		<UnsavedChangesGuard
			// oxlint-disable-next-line eslint/no-underscore-dangle -- react-hook-form names this method
			isDirty={() => form.control._getDirty() || isDirtyOverride}
		/>
	);
}

interface UnsavedChangesGuardProps {
	isDirty: () => boolean;
	/** For changes that still save after a navigation, but not after the tab closes. */
	isDirtyOnUnload?: () => boolean;
}

/** Asks before a navigation or an unload discards unsaved changes. */
export function UnsavedChangesGuard({
	isDirty,
	isDirtyOnUnload = isDirty,
}: UnsavedChangesGuardProps) {
	const confirmDiscard = useConfirmDiscard();
	return (
		<NavigationBlocker
			shouldBlockFn={async () => isDirty() && !(await confirmDiscard({}))}
			enableBeforeUnload={isDirtyOnUnload}
		/>
	);
}

export function useConfirmDiscard() {
	return useConfirm({
		title: t`Discard changes?`,
		description: t`You’ll lose anything you’ve entered in this form.`,
		confirmLabel: t`Discard`,
		cancelLabel: t`Keep editing`,
		variant: "destructive",
	});
}
