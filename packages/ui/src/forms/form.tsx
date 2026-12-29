import { type ReactNode, useContext } from "react";
import {
	type FieldValues,
	FormProvider,
	type UseFormReturn,
} from "react-hook-form";
import { ConfirmContext } from "../components/confirm-dialog/use-confirm";
import { FormNavigationGuard } from "./form-navigation-guard";

interface FormProps<
	TFieldValues extends FieldValues,
	TTransformedValues = TFieldValues,
> extends UseFormReturn<TFieldValues, unknown, TTransformedValues> {
	children: ReactNode;
	/** Whether state outside React Hook Form makes the form dirty. */
	isDirty?: boolean;
	/** Disable the automatic navigation guard for this form. */
	navigationGuard?: boolean;
}

/**
 * The form provider. Under a `ConfirmProvider`, it asks before a
 * navigation discards unsaved changes.
 */
export function Form<
	TFieldValues extends FieldValues,
	TTransformedValues = TFieldValues,
>({
	children,
	isDirty: isDirtyOverride = false,
	navigationGuard = true,
	...form
}: FormProps<TFieldValues, TTransformedValues>) {
	const hasConfirmProvider = useContext(ConfirmContext) !== null;

	return (
		<FormProvider {...form}>
			{hasConfirmProvider && navigationGuard ? (
				<FormNavigationGuard form={form} isDirtyOverride={isDirtyOverride} />
			) : null}
			{children}
		</FormProvider>
	);
}
