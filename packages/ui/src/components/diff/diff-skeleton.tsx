import { Skeleton } from "../../ui/skeleton";

/** Has the layout of `DiffBrowser`, so nothing jumps when the files arrive. */
export function DiffSkeleton() {
	return (
		<div className="flex min-h-0 flex-1 flex-col gap-4 p-4 md:flex-row">
			<Skeleton className="h-12 md:h-72 md:w-64" />
			<Skeleton className="h-72 md:flex-1" />
		</div>
	);
}
