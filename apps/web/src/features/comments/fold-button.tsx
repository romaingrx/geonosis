import { ShowMoreButton } from "@geonosis/ui/components/show-more";
import { Plural } from "@lingui/react/macro";
import type { Fold } from "./use-fold";

export function FoldButton({
	fold: { resolved, isUnfolded, toggle },
}: {
	fold: Fold;
}) {
	if (resolved === 0) return null;
	return (
		<ShowMoreButton expanded={isUnfolded} onToggle={toggle}>
			{isUnfolded ? (
				<Plural
					value={resolved}
					one="Hide # resolved comment"
					other="Hide # resolved comments"
				/>
			) : (
				<Plural
					value={resolved}
					one="Show # resolved comment"
					other="Show # resolved comments"
				/>
			)}
		</ShowMoreButton>
	);
}
