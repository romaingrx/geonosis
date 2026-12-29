import type { ReactNode } from "react";
import type { FieldPath, FieldValues } from "react-hook-form";
import { FormDescription, FormError, FormField } from "./form-field";
import { SelectControl } from "./select-control";

interface SelectFieldOption {
	value: string;
	label: ReactNode;
}

export interface SelectFieldProps<TValues extends FieldValues = FieldValues> {
	name: FieldPath<TValues>;
	label: ReactNode;
	/** See `LabeledField`. */
	hideLabel?: boolean;
	description?: ReactNode;
	options: readonly SelectFieldOption[];
	/** Empty-state trigger text for a *required* select. Unused when
	 *  `emptyLabel` is set — the two are alternatives, not layered. */
	placeholder?: ReactNode;
	/** Prepends a "clear" option with this label. Omit for a required
	 *  select. It writes `null`, the one spelling of "unset" the wire
	 *  carries. */
	emptyLabel?: ReactNode;
	/** Runs after the field takes a value that the user picked, for a
	 *  field that depends on this one. */
	onValueChange?: (value: string | null) => void;
}

/**
 * The `<Select>` sibling of {@link LabeledField}. Generic over `TValues`
 * so `name` is a typed path.
 *
 * ```tsx
 * <SelectField<ProjectValues> name="category" label="Category" options={opts} />
 * ```
 *
 * Drop into any form mounted under a `<Form {...form}>` provider.
 */
export function SelectField<TValues extends FieldValues = FieldValues>({
	name,
	label,
	hideLabel,
	description,
	options,
	placeholder,
	emptyLabel,
	onValueChange,
}: SelectFieldProps<TValues>) {
	const items =
		emptyLabel === undefined
			? options
			: [{ value: null, label: emptyLabel }, ...options];
	return (
		<FormField<TValues>
			name={name}
			data-slot="select-field"
			render={({ field }) => (
				<>
					<SelectControl
						label={label}
						hideLabel={hideLabel}
						value={field.value === "" ? null : (field.value ?? null)}
						options={items}
						onValueChange={(value) => {
							field.onChange(value);
							onValueChange?.(value);
						}}
						placeholder={placeholder}
						inputRef={field.ref}
						onBlur={field.onBlur}
					/>
					{description ? (
						<FormDescription>{description}</FormDescription>
					) : null}
					<FormError />
				</>
			)}
		/>
	);
}
