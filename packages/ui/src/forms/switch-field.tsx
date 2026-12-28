import type { ReactNode } from "react";
import type { FieldPath, FieldValues } from "react-hook-form";
import { Switch } from "../ui/switch";
import { FormDescription, FormError, FormField, FormLabel } from "./form-field";

export interface SwitchFieldProps<TValues extends FieldValues = FieldValues> {
	name: FieldPath<TValues>;
	label: ReactNode;
	description?: ReactNode;
}

/**
 * The `<Switch>` sibling of {@link LabeledField} and {@link SelectField}
 * for a boolean field. Generic over `TValues` so `name` is a typed path.
 *
 * The control sits at the end of the label row, not below it, because a
 * switch reads as the answer to the sentence its label asks.
 *
 * ```tsx
 * <SwitchField<ContactValues> name="is_approved" label="Approved" />
 * ```
 *
 * Drop into any form mounted under a `<Form {...form}>` provider.
 */
export function SwitchField<TValues extends FieldValues = FieldValues>({
	name,
	label,
	description,
}: SwitchFieldProps<TValues>) {
	return (
		<FormField<TValues>
			name={name}
			data-slot="switch-field"
			className="flex items-center justify-between gap-4"
			render={({ field }) => (
				<>
					<div className="grid gap-1">
						<FormLabel>{label}</FormLabel>
						{description ? (
							<FormDescription>{description}</FormDescription>
						) : null}
						<FormError />
					</div>
					<Switch
						inputRef={field.ref}
						checked={field.value === true}
						onCheckedChange={field.onChange}
						onBlur={field.onBlur}
					/>
				</>
			)}
		/>
	);
}
