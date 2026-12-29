import { useState } from "react";
import { useValueChange } from "../../hooks/use-value-change";
import { NumberInput, type NumberInputProps } from "./number-input";

type TextProps = Omit<NumberInputProps, "value" | "onChange">;

export interface WholeNumberInputProps extends TextProps {
	/** Only a new value replaces the text. A blank and a text such as "1a" are
	 *  both `NaN`, so a reset from one to the other needs a new `key`. */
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
export function WholeNumberInput(props: WholeNumberInputProps) {
	return <WholeNumberText {...props} blank={Number.NaN} />;
}

/**
 * A whole number that a blank clears. A blank is `null`. Other text that is
 * not a number is `NaN`, so a schema refuses it and the stored value stays.
 */
export function OptionalWholeNumberInput(props: OptionalWholeNumberInputProps) {
	return <WholeNumberText {...props} blank={null} />;
}

function WholeNumberText<Blank extends number | null>({
	value,
	blank,
	onChange,
	...inputProps
}: TextProps & {
	value: number | null | undefined;
	/** The value of an empty text. */
	blank: Blank;
	onChange: (value: number | Blank) => void;
}) {
	const parse = (typed: string) =>
		typed.trim() === "" ? blank : Number(typed);
	const [text, setText] = useState(() => format(value));
	useValueChange(value, (next) => {
		// The value of the typed text comes back, and must not rewrite "007".
		if (!Object.is(next, parse(text))) setText(format(next));
	});
	return (
		<NumberInput
			{...inputProps}
			inputMode="numeric"
			value={text}
			onChange={(event) => {
				setText(event.target.value);
				onChange(parse(event.target.value));
			}}
		/>
	);
}

function format(value: number | null | undefined): string {
	return value === null || value === undefined || Number.isNaN(value)
		? ""
		: String(value);
}
