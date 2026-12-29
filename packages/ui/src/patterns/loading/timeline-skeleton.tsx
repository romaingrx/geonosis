import { cn } from "../../lib/utils";
import { Skeleton } from "../../ui/skeleton";

const WIDTHS = ["w-2/3", "w-1/2", "w-3/4", "w-2/5"] as const;

interface TimelineSkeletonProps {
	rows?: number;
	className?: string;
}

/** The shape of a timeline: a rail with 36 px event lines. */
export function TimelineSkeleton({
	rows = 6,
	className,
}: TimelineSkeletonProps) {
	return (
		<div
			data-slot="timeline-skeleton"
			className={cn("flex flex-col", className)}
		>
			{Array.from({ length: rows }, (_, index) => (
				<div key={index} className="flex h-row items-center gap-3">
					<Skeleton className="size-5 shrink-0 rounded-full" />
					<Skeleton className={cn("h-3.5", WIDTHS[index % WIDTHS.length])} />
					<Skeleton className="ml-auto h-3 w-12 shrink-0" />
				</div>
			))}
		</div>
	);
}
