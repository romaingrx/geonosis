import { cn } from "../../lib/utils";
import { Skeleton } from "../../ui/skeleton";

const WIDTHS = ["w-1/3", "w-1/2", "w-2/5", "w-3/5", "w-1/4"] as const;

interface ListGroupsSkeletonProps {
	/** The number of rows of each group. */
	groups?: ReadonlyArray<number>;
	className?: string;
}

const DEFAULT_GROUPS: ReadonlyArray<number> = [5, 3];

/** The shape of a grouped list: a 36 px group header, then 36 px rows of
 *  an identifier, a title, and meta values. */
export function ListGroupsSkeleton({
	groups = DEFAULT_GROUPS,
	className,
}: ListGroupsSkeletonProps) {
	return (
		<div
			data-slot="list-groups-skeleton"
			className={cn("flex flex-col", className)}
		>
			{groups.map((rows, group) => (
				// oxlint-disable-next-line react/no-array-index-key -- a skeleton list has a fixed length and never reorders
				<div key={group} className="flex flex-col">
					<div className="flex h-9 items-center gap-2 rounded-lg bg-muted px-4">
						<Skeleton className="size-4 bg-background" />
						<Skeleton className="h-3.5 w-24 bg-background" />
					</div>
					{Array.from({ length: rows }, (_, index) => (
						<div key={index} className="flex h-9 items-center gap-3 px-4">
							<Skeleton className="h-3 w-20 shrink-0" />
							<Skeleton
								className={cn("h-3.5", WIDTHS[(group + index) % WIDTHS.length])}
							/>
							<Skeleton className="ml-auto h-3 w-16 shrink-0" />
							<Skeleton className="size-5 shrink-0 rounded-full" />
						</div>
					))}
				</div>
			))}
		</div>
	);
}
