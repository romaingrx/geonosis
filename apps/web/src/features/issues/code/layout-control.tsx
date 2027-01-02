import { DiffLayoutControl } from "@geonosis/ui/components/diff";
import { useIsMobile } from "@geonosis/ui/hooks/use-mobile";
import { usePreferences } from "../../preferences/embeds";

/** A phone has room for one column only, so it gets no choice. */
export function LayoutControl() {
	const isMobile = useIsMobile();
	const layout = usePreferences((state) => state.diffLayout);
	const setLayout = usePreferences((state) => state.setDiffLayout);
	return isMobile ? null : (
		<DiffLayoutControl value={layout} onChange={setLayout} />
	);
}
