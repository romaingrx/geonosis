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
	/** Tries to save the changes before it asks. Resolves whether they are saved. */
	trySave?: () => Promise<boolean>;
	onDiscard?: () => void;
}

/** Asks before a navigation or an unload discards unsaved changes. */
export function UnsavedChangesGuard({
	isDirty,
	trySave,
	onDiscard,
}: UnsavedChangesGuardProps) {
	const confirmDiscard = useConfirmDiscard();
	return (
		<NavigationBlocker
			shouldBlockFn={async () => {
				if (!isDirty() || (await trySave?.())) return false;
				if (!(await confirmDiscard({}))) return true;
				onDiscard?.();
				return false;
			}}
			enableBeforeUnload={isDirty}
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
