import type { ReactNode } from "react";
import { textVariants } from "../../lib/typography";
import { cn } from "../../lib/utils";
import {
	Collapsible,
	CollapsibleContent,
	CollapsibleTrigger,
} from "../../ui/collapsible";
import { CollapsibleChevron } from "../collapsible-chevron";
import {
	ENTITY_LIST_ROW_OVERLAY,
	ENTITY_LIST_ROW_STRETCHED,
} from "../entity-list-row";

export interface RecordRowProps {
	/** The accessible name of the control that opens the row, such as
	 *  "Details of Dupont Luc". */
	label: string;
	/** The line: a link to the record, its badges and a key fact. Its links
	 *  and buttons stay clickable. A click on the rest of the line opens
	 *  the row. */
	summary: ReactNode;
	/** Controls at the end of the line, such as an edit button and a menu
	 *  trigger. */
	actions?: ReactNode;
	/** The details that show under the line while the row is open. */
	children: ReactNode;
}

/** One record of a {@link RecordList} as a line of 40 px or more that opens
 *  on its details. It sits in `EntityListRows`, as a card `EntityListRow` does. */
export function RecordRow({
	label,
	summary,
	actions,
	children,
}: RecordRowProps) {
	return (
		<li data-slot="record-row" className="border-b last:border-b-0">
			<Collapsible>
				<div
					className={cn(
						ENTITY_LIST_ROW_STRETCHED,
						"flex min-h-10 min-w-0 items-center gap-2 pr-2 pl-1",
					)}
				>
					<CollapsibleTrigger
						data-slot="record-row-trigger"
						aria-label={label}
						className={cn(
							ENTITY_LIST_ROW_OVERLAY,
							"flex size-7 shrink-0 items-center justify-center text-muted-foreground",
						)}
					>
						<CollapsibleChevron />
					</CollapsibleTrigger>
					<div
						className={cn(
							textVariants({ size: "body" }),
							"pointer-events-none relative flex min-w-0 flex-1 items-center gap-3 [&_a]:pointer-events-auto [&_button]:pointer-events-auto",
						)}
					>
						{summary}
					</div>
					{actions ? (
						<div className="relative flex shrink-0 items-center gap-1">
							{actions}
						</div>
					) : null}
				</div>
				<CollapsibleContent>
					<div className="pt-1 pr-4 pb-4 pl-10">{children}</div>
				</CollapsibleContent>
			</Collapsible>
		</li>
	);
}
