import {
	fromChoice,
	NULL_CHOICE,
	type NullableChoice,
	toChoice,
} from "../../lib/nullable-choice";
import { NoValue } from "../../value/no-value";
import {
	SegmentedControl,
	type SegmentedControlOption,
} from "./segmented-control";

export interface NullableSegmentedControlProps<T extends string> {
	value: T | null;
	options: ReadonlyArray<SegmentedControlOption<T>>;
	/** Not called for a click on the active segment. */
	onChange: (value: T | null) => void;
	/** Names the last segment, which stands for `null`. */
	nullLabel: string;
	"aria-label": string;
	size?: "sm" | "md";
	disabled?: boolean;
	className?: string;
}

export function NullableSegmentedControl<T extends string>({
	value,
	options,
	onChange,
	nullLabel,
	...rest
}: NullableSegmentedControlProps<T>) {
	return (
		<SegmentedControl<NullableChoice<T>>
			{...rest}
			value={toChoice(value)}
			options={[
				...options,
				{ value: NULL_CHOICE, label: <NoValue />, ariaLabel: nullLabel },
			]}
			onChange={(choice) => {
				const next = fromChoice(choice);
				if (next !== value) onChange(next);
			}}
		/>
	);
}
