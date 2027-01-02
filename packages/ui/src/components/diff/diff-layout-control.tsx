import { t } from "@lingui/core/macro";
import { SegmentedControl } from "../segmented-control";
import type { DiffLayout } from "./types";

export interface DiffLayoutControlProps {
	value: DiffLayout;
	onChange: (layout: DiffLayout) => void;
}

export function DiffLayoutControl({ value, onChange }: DiffLayoutControlProps) {
	return (
		<SegmentedControl
			aria-label={t`Layout`}
			value={value}
			options={[
				{ value: "unified", label: t`One column` },
				{ value: "split", label: t`Two columns` },
			]}
			onChange={onChange}
		/>
	);
}
