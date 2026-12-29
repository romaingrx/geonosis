import type { ReactNode } from "react";
import { EmptyState } from "../empty-state";
import { PartialListNote } from "../partial-list-note";

export interface RecordListProps {
	shown: number;
	total: number;
	emptyText: ReactNode;
	/** The add button, as the last line of the list. It can render nothing
	 *  without the permission to add. */
	addAction?: ReactNode;
	/** The records: `EntityListRows`, a table, or another stack of rows. */
	children: ReactNode;
}

/** The records of one parent in one bordered list. */
export function RecordList({
	shown,
	total,
	emptyText,
	addAction,
	children,
}: RecordListProps) {
	if (shown === 0) {
		return (
			<EmptyState variant="section" title={emptyText} action={addAction} />
		);
	}
	return (
		<div data-slot="record-list" className="flex flex-col gap-2">
			<div className="@container overflow-hidden rounded-lg border bg-card">
				{children}
				{addAction ? (
					<div className="border-t p-1 empty:hidden">{addAction}</div>
				) : null}
			</div>
			<PartialListNote shown={shown} total={total} />
		</div>
	);
}
