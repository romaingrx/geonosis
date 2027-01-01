import { Skeleton } from "@geonosis/ui/skeleton";

/** Has the layout of the page with the code, so nothing jumps when it arrives. */
export function CodeSkeleton() {
	return (
		<>
			<div className="flex flex-col gap-1 border-b px-4 py-3 md:px-6">
				<Skeleton className="h-6 w-64 max-w-full" />
				<Skeleton className="h-5 w-48" />
			</div>
			<div className="flex min-h-0 flex-1 flex-col gap-4 p-4 md:flex-row">
				<Skeleton className="h-12 md:h-72 md:w-64" />
				<Skeleton className="h-72 md:flex-1" />
			</div>
		</>
	);
}
