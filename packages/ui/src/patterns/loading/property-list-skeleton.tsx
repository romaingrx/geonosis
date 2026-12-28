import { cn } from "../../lib/utils";
import { Skeleton } from "../../ui/skeleton";

const WIDTHS = ["w-3/4", "w-1/2", "w-2/3", "w-2/5", "w-3/5", "w-1/2"] as const;

export interface PropertyListSkeletonProps {
	rows?: number;
	className?: string;
}

/** The shape of a list of related records, such as the people of an issue:
 *  32 px rows of an icon and a value. */
export function PropertyListSkeleton({
	rows = 8,
	className,
}: PropertyListSkeletonProps) {
	return (
		<div
			data-slot="property-list-skeleton"
			className={cn("flex flex-col", className)}
		>
			{Array.from({ length: rows }, (_, index) => (
				<div key={index} className="flex h-8 items-center gap-2.5">
					<Skeleton className="size-4 shrink-0" />
					<Skeleton className={cn("h-3.5", WIDTHS[index % WIDTHS.length])} />
				</div>
			))}
		</div>
	);
}
