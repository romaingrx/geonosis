import { type ReactNode, useId } from "react";
import type { FieldPath, FieldValues } from "react-hook-form";
import { Combobox } from "../components/combobox";
import {
	FormControl,
	FormDescription,
	FormError,
	FormField,
	FormLabel,
} from "./form-field";

/** A choice. A null value is the empty choice. */
interface ComboboxFieldOption {
	value: string | null;
	label: string;
}

export interface ComboboxFieldProps<TValues extends FieldValues = FieldValues> {
	name: FieldPath<TValues>;
	label: ReactNode;
	description?: ReactNode;
	options: ReadonlyArray<ComboboxFieldOption>;
	/** Shows while the field has no value and no `emptyLabel` is set, and in
	 *  the search input. */
	placeholder: string;
	/** Prepends a choice with this label. It writes `null`. Omit it
	 *  for a required field. */
	emptyLabel?: string;
	/** Runs after the field takes a value that the user picked, for a field
	 *  that depends on this one. */
	onValueChange?: (value: string | null) => void;
}

/** A {@link SelectField} with a search, for a list that is too long to scan. */
export function ComboboxField<TValues extends FieldValues = FieldValues>({
	name,
	label,
	description,
	options,
	placeholder,
	emptyLabel,
	onValueChange,
}: ComboboxFieldProps<TValues>) {
	const labelId = useId();
	const items =
		emptyLabel === undefined
			? options
			: [{ value: null, label: emptyLabel }, ...options];
	return (
		<FormField<TValues>
			name={name}
			data-slot="combobox-field"
			render={({ field }) => (
				<>
					<FormLabel id={labelId}>{label}</FormLabel>
					<FormControl>
						<Combobox<ComboboxFieldOption>
							ref={field.ref}
							value={
								items.find(({ value }) => value === (field.value ?? null)) ??
								null
							}
							onValueChange={({ value }) => {
								field.onChange(value);
								onValueChange?.(value);
							}}
							items={items}
							getKey={({ value }) => value ?? ""}
							getLabel={(option) => option.label}
							placeholder={placeholder}
							// The popup grows with its labels, as the one of a select.
							contentClassName="w-auto min-w-(--anchor-width)"
							onBlur={field.onBlur}
							aria-labelledby={labelId}
						/>
					</FormControl>
					{description ? (
						<FormDescription>{description}</FormDescription>
					) : null}
					<FormError />
				</>
			)}
		/>
	);
}
