import { SegmentedControl } from "@geonosis/ui/components/segmented-control";
import { useLingui } from "@lingui/react/macro";
import { usePreferences } from "../preferences/store";

export function LayoutControl() {
	const { t } = useLingui();
	const layout = usePreferences((state) => state.diffLayout);
	const setLayout = usePreferences((state) => state.setDiffLayout);
	return (
		<SegmentedControl
			aria-label={t`Layout`}
			value={layout}
			options={[
				{ value: "unified", label: t`One column` },
				{ value: "split", label: t`Two columns` },
			]}
			onChange={setLayout}
		/>
	);
}
