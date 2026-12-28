import type { ReactNode } from "react";
import {
	InlineSelect,
	type InlineSelectOption,
	type InlineSelectProps,
} from "./inline-select";

export interface NullableInlineSelectProps<T extends string> extends Omit<
	InlineSelectProps<T>,
	"value" | "onChange" | "renderValue"
> {
	value: T | null;
	onChange: (next: T | null) => void | Promise<void>;
	/** Labels the last option, which stands for `null`. */
	nullLabel: ReactNode;
}

export function NullableInlineSelect<T extends string>({
	value,
	options,
	onChange,
	nullLabel,
	...rest
}: NullableInlineSelectProps<T>) {
	const choices: ReadonlyArray<InlineSelectOption<T | null>> = [
		...options,
		{ value: null, label: nullLabel },
	];
	return (
		<InlineSelect<T | null>
			{...rest}
			value={value}
			options={choices}
			onChange={onChange}
		/>
	);
}
