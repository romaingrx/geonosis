import { useState } from "react";
import { NumberInput, type NumberInputProps } from "./number-input";

type TextProps = Omit<NumberInputProps, "value" | "onChange">;

export interface WholeNumberInputProps extends TextProps {
	value: number | undefined;
	onChange: (value: number) => void;
}

interface OptionalWholeNumberInputProps extends TextProps {
	value: number | null;
	onChange: (value: number | null) => void;
}

/**
 * A whole number. The text stays as typed, and the value is `Number(text)`.
 * A blank is `NaN`, not 0, so a schema or the server refuses it. JSON
 * sends `NaN` as `null`.
 */
export function WholeNumberInput({
	value,
	onChange,
	...inputProps
}: WholeNumberInputProps) {
	return (
		<WholeNumberText
			{...inputProps}
			initial={value}
			onText={(typed) =>
				onChange(typed.trim() === "" ? Number.NaN : Number(typed))
			}
		/>
	);
}

/**
 * A whole number that a blank clears. A blank is `null`. Other text that is
 * not a number is `NaN`, so a schema refuses it and the stored value stays.
 */
export function OptionalWholeNumberInput({
	value,
	onChange,
	...inputProps
}: OptionalWholeNumberInputProps) {
	return (
		<WholeNumberText
			{...inputProps}
			initial={value ?? undefined}
			onText={(typed) => onChange(typed.trim() === "" ? null : Number(typed))}
		/>
	);
}

function WholeNumberText({
	initial,
	onText,
	...inputProps
}: TextProps & {
	initial: number | undefined;
	onText: (typed: string) => void;
}) {
	const [text, setText] = useState(
		initial === undefined ? "" : String(initial),
	);
	return (
		<NumberInput
			{...inputProps}
			inputMode="numeric"
			value={text}
			onChange={(event) => {
				setText(event.target.value);
				onText(event.target.value);
			}}
		/>
	);
}
