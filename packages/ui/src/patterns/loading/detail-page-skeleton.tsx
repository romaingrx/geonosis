import { Skeleton } from "../../ui/skeleton";
import { DetailBody, DetailLayout } from "../detail-layout";
import { DetailCardsSkeleton } from "./detail-cards-skeleton";
import { PropertyListSkeleton } from "./property-list-skeleton";

interface DetailPageSkeletonProps {
	/** The page shows `KeyFacts` under its header. */
	facts?: boolean;
	/** The page shows tabs over its body. */
	tabs?: boolean;
	/** The sidebar has more than the properties, such as the people of the
	 *  record. */
	aside?: boolean;
}

/** The shape of a record page while the record loads: the title, the
 *  description, the line of facts, the properties, then the body. */
export function DetailPageSkeleton({
	facts = false,
	tabs = false,
	aside = false,
}: DetailPageSkeletonProps) {
	return (
		<DetailBody
			header={
				<div className="flex flex-col gap-1">
					<Skeleton className="h-7 w-80 max-w-full" />
					<Skeleton className="h-5 w-full max-w-prose" />
					<Skeleton className="h-5 w-72 max-w-full" />
				</div>
			}
			facts={facts ? <Skeleton className="h-28 detail-wide:h-15" /> : undefined}
			properties={
				<div className="flex gap-1.5 overflow-hidden *:shrink-0 detail-wide:flex-col detail-wide:gap-2 detail-wide:*:w-full">
					<Skeleton className="h-7 w-28" />
					<Skeleton className="h-7 w-32" />
					<Skeleton className="h-7 w-32" />
					<Skeleton className="h-7 w-24" />
				</div>
			}
			aside={aside ? <PropertyListSkeleton rows={2} /> : undefined}
		>
			{tabs ? <Skeleton className="h-9 w-56" /> : null}
			<DetailLayout>
				<DetailCardsSkeleton cards={["h-24", "h-40"]} />
			</DetailLayout>
		</DetailBody>
	);
}
