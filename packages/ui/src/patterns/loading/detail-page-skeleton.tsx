import { Skeleton } from "../../ui/skeleton";
import { DetailBody, DetailLayout } from "../detail-layout";
import { DetailCardsSkeleton } from "./detail-cards-skeleton";
import { PropertyListSkeleton } from "./property-list-skeleton";

interface DetailPageSkeletonProps {
	/** The page says under its header what the record belongs to. */
	facts?: boolean;
	/** The page shows tabs over its body. */
	tabs?: boolean;
	/** The sidebar has more than the properties, such as the people of the
	 *  record. */
	aside?: boolean;
}

/** The shape of a record page while the record loads: the title
 *  and its line, the facts, the properties, then the body. */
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
					<Skeleton className="h-5 w-48" />
				</div>
			}
			facts={facts ? <Skeleton className="h-10" /> : undefined}
			properties={
				<div className="flex flex-col gap-2">
					<Skeleton className="h-4 w-16" />
					<Skeleton className="h-6" />
					<Skeleton className="h-6" />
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
