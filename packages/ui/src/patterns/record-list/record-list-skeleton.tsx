import { cn } from "../../lib/utils";
import { Skeleton } from "../../ui/skeleton";

const WIDTHS = ["w-1/3", "w-2/5", "w-1/4"] as const;

/** The shape of a {@link RecordList} of 40 px rows. */
export function RecordListSkeleton({ rows = 3 }: { rows?: number }) {
	return (
		<div
			data-slot="record-list-skeleton"
			className="flex flex-col divide-y rounded-lg border"
		>
			{Array.from({ length: rows }, (_, index) => (
				<div key={index} className="flex h-10 items-center gap-3 px-3">
					<Skeleton className="size-4 shrink-0" />
					<Skeleton className={cn("h-3.5", WIDTHS[index % WIDTHS.length])} />
					<Skeleton className="ml-auto h-3 w-16 shrink-0" />
				</div>
			))}
		</div>
	);
}
