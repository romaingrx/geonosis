import type { ReactNode } from "react";
import { CollapsibleChevron } from "../../components/collapsible-chevron";
import { Heading, HeadingSection } from "../../components/heading";
import { textVariants } from "../../lib/typography";
import { cn } from "../../lib/utils";
import {
	Collapsible,
	CollapsibleContent,
	CollapsibleTrigger,
} from "../../ui/collapsible";
import { MetaRow } from "../meta-row";
import { sectionLineClass, sectionLineTitleClass } from "./section-header";

export interface StoredFold {
	/** No value until the user opens or closes the section. */
	open: boolean | undefined;
	onOpenChange: (open: boolean) => void;
}

interface FoldSectionProps {
	title: string;
	/** The values that the closed row shows after the title, one element
	 *  for each value. The open section hides them. */
	summary?: ReactNode;
	/** Opens the section when the user has not chosen a state. */
	defaultOpen: boolean;
	/** The state that the user chose, kept outside the section. Without it,
	 *  the section keeps its own state. */
	stored?: StoredFold;
	"data-slot"?: string;
	"aria-busy"?: boolean;
	children: ReactNode;
}

/**
 * A section that folds into one line: a chevron, the title, and a
 * summary of its values. `DetailLayout` joins two closed folds that are
 * next to each other, as it joins two empty sections.
 */
export function FoldSection({
	title,
	summary,
	defaultOpen,
	stored,
	"data-slot": slot = "fold-section",
	"aria-busy": busy,
	children,
}: FoldSectionProps) {
	return (
		<Collapsible
			render={<section />}
			data-slot={slot}
			data-line=""
			aria-busy={busy}
			open={stored ? (stored.open ?? defaultOpen) : undefined}
			defaultOpen={defaultOpen}
			onOpenChange={stored?.onOpenChange}
			className="flex flex-col"
		>
			<Heading size="group">
				<CollapsibleTrigger
					className={cn(
						sectionLineClass,
						"group/fold w-full cursor-pointer text-left outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset",
					)}
				>
					<span
						className={cn(sectionLineTitleClass, "flex items-center gap-2")}
					>
						<CollapsibleChevron className="text-muted-foreground transition-colors group-hover/fold:text-foreground" />
						<span className="min-w-0 truncate">{title}</span>
					</span>
					{summary ? (
						<MetaRow
							render={<span />}
							wrap={false}
							aria-hidden
							className={cn(
								textVariants({ weight: "normal" }),
								"flex-1 **:text-inherit in-aria-expanded:invisible",
							)}
						>
							{summary}
						</MetaRow>
					) : null}
				</CollapsibleTrigger>
			</Heading>
			{/* A closed section stays in the page, so the search of the
			    browser finds its values and opens it. */}
			<CollapsibleContent hiddenUntilFound>
				<HeadingSection>{children}</HeadingSection>
			</CollapsibleContent>
		</Collapsible>
	);
}
