import type { ReactNode } from "react";
import { EntityListRows } from "../../components/entity-list-row";
import { PartialListNote } from "../partial-list-note";
import { Section } from "../section";

interface EntityListSectionProps {
	title: ReactNode;
	/** The count of the rows in `children`. */
	shown: number;
	/** The count of the records on the server. */
	total: number;
	/** The control beside the title, such as an add button. */
	action?: ReactNode;
	/** The line under the rows, such as a "show more" button. */
	footer?: ReactNode;
	/** The `EntityListRow`s. */
	children: ReactNode;
}

/** A titled list of linked rows in the body of a record, such as the
 *  issues of a project. With no record, it takes one line. The bordered
 *  register of a dashboard is `EntityListCard`. */
export function EntityListSection({
	title,
	shown,
	total,
	action,
	footer,
	children,
}: EntityListSectionProps) {
	if (total === 0) {
		return (
			<Section
				data-slot="entity-list-section"
				title={title}
				action={action}
				empty
			/>
		);
	}
	return (
		<Section
			data-slot="entity-list-section"
			title={title}
			count={total}
			action={action}
		>
			<div className="flex flex-col gap-1">
				<EntityListRows bleed>{children}</EntityListRows>
				{footer}
				<PartialListNote shown={shown} total={total} />
			</div>
		</Section>
	);
}
