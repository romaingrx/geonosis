import { DiffSkeleton } from "@geonosis/ui/components/diff";
import { Skeleton } from "@geonosis/ui/skeleton";

/** Has the layout of `CodeContent`, so nothing jumps when it arrives. */
export function CodeSkeleton() {
	return (
		<>
			<div className="flex flex-col gap-1 border-b px-4 py-3 md:px-6">
				<Skeleton className="h-6 w-64 max-w-full" />
				<Skeleton className="h-5 w-48" />
			</div>
			<DiffSkeleton />
		</>
	);
}
