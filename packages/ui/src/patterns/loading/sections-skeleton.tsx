import { Skeleton } from "../../ui/skeleton";
import { RecordListSkeleton } from "../record-list/record-list-skeleton";
import { sectionLineClass } from "../section/section-header";

interface SectionsSkeletonProps {
	/** The number of sections of the loaded view. */
	sections: number;
	/** The empty sections after them, which take one line each. */
	lines?: number;
}

/** The shape of a tab of titled sections, such as the administration of a
 *  case: a title over one row for each section. A loaded section is
 *  rarely shorter than its block, so the content under the tab stays out
 *  of view until the tab loads. */
export function SectionsSkeleton({
	sections,
	lines = 0,
}: SectionsSkeletonProps) {
	return (
		<div data-slot="sections-skeleton" className="flex flex-col gap-8">
			{Array.from({ length: sections }, (_, index) => (
				<div key={index} className="flex flex-col gap-3">
					<Skeleton className="h-5 w-32" />
					<RecordListSkeleton rows={1} />
				</div>
			))}
			{Array.from({ length: lines }, (_, index) => (
				<div key={index} className={sectionLineClass}>
					<Skeleton className="h-5 w-32" />
				</div>
			))}
		</div>
	);
}
