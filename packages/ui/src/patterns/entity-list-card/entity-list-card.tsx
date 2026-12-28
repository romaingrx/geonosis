import type { ReactNode } from "react";
import { Section } from "../section";

interface EntityListCardProps {
	title: ReactNode;
	/** The count of all the rows, which can be more than the card shows. */
	count?: number;
	/** Optional trailing header slot — typically a "View all" link. */
	action?: ReactNode;
	children: ReactNode;
}

/**
 * Bordered card framing a short list of entity rows — the dashboard-panel
 * register. The body is the caller's `EntityListRows` or an empty state.
 */
export function EntityListCard({
	title,
	count,
	action,
	children,
}: EntityListCardProps) {
	return (
		<Section
			data-slot="entity-list-card"
			title={title}
			count={count}
			action={action}
			className="min-w-0 gap-0 overflow-hidden rounded-lg border bg-card"
			headerClassName="border-b px-4 py-3"
		>
			{children}
		</Section>
	);
}
