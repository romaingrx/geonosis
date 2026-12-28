import { t } from "@lingui/core/macro";
import { Button } from "../../ui/button";

interface LoadMoreButtonProps {
	hasMore: boolean;
	loading: boolean;
	onLoadMore: () => void;
	className?: string;
}

/** The button under a paged list that loads its next page. It shows
 *  nothing on the last page. */
export function LoadMoreButton({
	hasMore,
	loading,
	onLoadMore,
	className,
}: LoadMoreButtonProps) {
	if (!hasMore) return null;
	return (
		<Button
			type="button"
			variant="ghost"
			loading={loading}
			data-slot="load-more-button"
			className={className}
			onClick={onLoadMore}
		>
			{t`Load more`}
		</Button>
	);
}
