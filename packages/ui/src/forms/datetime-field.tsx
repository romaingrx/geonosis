import type { ReactNode } from "react";
import type { FieldPath, FieldValues } from "react-hook-form";
import { type DateIntent, DateTimePicker } from "../components/date-picker";
import {
	FormControl,
	FormDescription,
	FormError,
	FormField,
	FormLabel,
} from "./form-field";

export interface DateTimeFieldProps<TValues extends FieldValues = FieldValues> {
	name: FieldPath<TValues>;
	label: ReactNode;
	intent: DateIntent;
	description?: ReactNode;
	/** Trigger text shown when no instant is set. */
	placeholder?: ReactNode;
	/** Omit for a required datetime: an empty value then fails validation. */
	clearable?: boolean;
}

/**
 * Form wiring around {@link DateTimePicker}. The wire value is an ISO
 * 8601 instant (`Date.toISOString()`), or `null` when cleared.
 */
export function DateTimeField<TValues extends FieldValues = FieldValues>({
	name,
	label,
	intent,
	description,
	placeholder,
	clearable = false,
}: DateTimeFieldProps<TValues>) {
	return (
		<FormField<TValues>
			name={name}
			data-slot="datetime-field"
			render={({ field }) => (
				<>
					<FormLabel>{label}</FormLabel>
					<FormControl>
						<DateTimePicker
							ref={field.ref}
							intent={intent}
							// A required field starts as "" so that validation fails on it.
							value={field.value === "" ? null : field.value}
							onChange={field.onChange}
							onBlur={field.onBlur}
							placeholder={placeholder}
							clearable={clearable}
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
