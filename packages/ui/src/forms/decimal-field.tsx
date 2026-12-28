import type { ReactNode } from "react";
import type { FieldPath, FieldValues } from "react-hook-form";
import { NumberInput } from "../components/number-input";
import { fromWireDecimal, toWireDecimal } from "../lib/decimal";
import { LabeledField } from "./labeled-field";

export interface DecimalFieldProps<TValues extends FieldValues = FieldValues> {
	name: FieldPath<TValues>;
	label: ReactNode;
	description?: ReactNode;
	/** The unit after the input, such as a currency code. */
	suffix?: ReactNode;
	readOnly?: boolean;
	/** Runs after the field takes a value that the user typed, for a field
	 *  that depends on this one. */
	onValueChange?: (value: string | null) => void;
}

/**
 * A decimal string, as the API carries amounts and rates. The input keeps the
 * text as typed, because the separators of a half-typed number do not have
 * their final meaning yet. A value that the text does not give, such as after
 * a form reset, replaces the text.
 */
export function DecimalField<TValues extends FieldValues = FieldValues>({
	name,
	label,
	description,
	suffix,
	readOnly,
	onValueChange,
}: DecimalFieldProps<TValues>) {
	return (
		<LabeledField<TValues>
			name={name}
			label={label}
			description={description}
			render={({ value, ref, onChange, ...field }) => (
				<NumberInput
					{...field}
					suffix={suffix}
					readOnly={readOnly}
					ref={(input) => {
						ref(input);
						if (input && toWireDecimal(input.value) !== (value ?? null))
							input.value = fromWireDecimal(value ?? "");
					}}
					onChange={(event) => {
						const typed = toWireDecimal(event.target.value);
						onChange(typed);
						onValueChange?.(typed);
					}}
				/>
			)}
		/>
	);
}
