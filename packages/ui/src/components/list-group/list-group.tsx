import type { ReactNode } from "react";
import { cn } from "../../lib/utils";
import {
	Collapsible,
	CollapsibleContent,
	CollapsibleTrigger,
} from "../../ui/collapsible";
import { CollapsibleChevron } from "../collapsible-chevron";
import { Heading, HeadingCount, HeadingSection } from "../heading";

export interface ListGroupProps {
	/** A 16 px glyph before the name: the status of the group. The title
	 *  names the group, so make the glyph decorative. */
	icon?: ReactNode;
	title: ReactNode;
	/** The number of rows of the group. Omit it when it is not known. */
	count?: number;
	defaultOpen?: boolean;
	/** The id of the heading, for the list of the group to name itself
	 *  with `aria-labelledby`. */
	headingId?: string;
	/** The rows of the group, usually `EntityListRows`. */
	children: ReactNode;
	className?: string;
}

/**
 * One group of a list without column headers. The header carries the
 * group name and the count, and it opens or closes the group. The header
 * sticks to the top of the scroll area while its rows pass under it. The
 * group name takes the current level; the rows rank one level under it.
 */
export function ListGroup({
	icon,
	title,
	count,
	defaultOpen = true,
	headingId,
	children,
	className,
}: ListGroupProps) {
	return (
		<Collapsible
			data-slot="list-group"
			defaultOpen={defaultOpen}
			className={cn("flex flex-col", className)}
		>
			<Heading
				size="group"
				id={headingId}
				className="sticky top-0 z-10 bg-background"
			>
				<CollapsibleTrigger
					className={cn(
						"flex h-row w-full cursor-pointer items-center gap-2 rounded-lg bg-muted px-4 text-left outline-none",
						"transition-colors hover:bg-track focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset",
					)}
				>
					<CollapsibleChevron className="size-3.5 text-muted-foreground" />
					{icon ? <span className="flex shrink-0">{icon}</span> : null}
					<span className="min-w-0 truncate text-foreground">{title}</span>
					{count !== undefined && (
						<HeadingCount value={count} className="shrink-0" />
					)}
				</CollapsibleTrigger>
			</Heading>
			{/* A closed group keeps its rows, hidden, so the list highlight
			    still knows where a hidden row sits. */}
			<CollapsibleContent
				keepMounted
				// A row that scrolls into view stops below the sticky header.
				className="**:data-row-id:scroll-mt-row"
			>
				<HeadingSection>{children}</HeadingSection>
			</CollapsibleContent>
		</Collapsible>
	);
}
