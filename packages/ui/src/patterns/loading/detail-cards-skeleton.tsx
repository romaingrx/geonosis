import { cn } from "../../lib/utils";
import { Skeleton } from "../../ui/skeleton";

export interface DetailCardsSkeletonProps {
	/**
	 * Card heights as Tailwind class strings. One skeleton block per
	 * entry. Default `["h-32", "h-48", "h-32"]` — a header strip, a
	 * hero card, and a secondary strip.
	 */
	cards?: readonly string[];
	className?: string;
}

const DEFAULT_CARDS = ["h-32", "h-48", "h-32"] as const;

/**
 * Detail-page pending placeholder. Renders a stack of skeleton cards
 * at the requested heights so the layout doesn't shift when the loaded
 * detail panel arrives.
 *
 * Domain-free — pages pick the card shapes that approximate their
 * content. Per-entity polished skeletons (mirroring real sections) are
 * a follow-up if the generic version is visibly off.
 */
export function DetailCardsSkeleton({
	cards = DEFAULT_CARDS,
	className,
}: DetailCardsSkeletonProps) {
	return (
		<div
			data-slot="detail-cards-skeleton"
			className={cn("flex flex-col gap-4", className)}
		>
			{cards.map((heightClass, index) => (
				// oxlint-disable-next-line react/no-array-index-key -- a skeleton list has a fixed length and never reorders
				<Skeleton key={index} className={cn("w-full", heightClass)} />
			))}
		</div>
	);
}
