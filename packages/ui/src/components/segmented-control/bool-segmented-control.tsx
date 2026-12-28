import { t } from "@lingui/core/macro";
import { NullableSegmentedControl } from "./nullable-segmented-control";

const TRUE = "true";
const FALSE = "false";

interface BoolSegmentedControlProps {
	value: boolean | null;
	onChange: (value: boolean | null) => void;
	"aria-label": string;
	disabled?: boolean;
}

export function BoolSegmentedControl({
	value,
	onChange,
	...rest
}: BoolSegmentedControlProps) {
	return (
		<NullableSegmentedControl<typeof TRUE | typeof FALSE>
			{...rest}
			value={value === null ? null : value ? TRUE : FALSE}
			options={[
				{ value: TRUE, label: t`Yes` },
				{ value: FALSE, label: t`No` },
			]}
			nullLabel={t`Unknown`}
			onChange={(next) => onChange(next === null ? null : next === TRUE)}
		/>
	);
}
