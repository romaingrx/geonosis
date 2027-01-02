import {
	Collapsible,
	CollapsibleContent,
	CollapsibleTrigger,
} from "@geonosis/ui/collapsible";
import { CollapsibleChevron } from "@geonosis/ui/components/collapsible-chevron";
import { Heading, HeadingSection } from "@geonosis/ui/components/heading";
import { InlineMarkdown } from "@geonosis/ui/components/markdown";
import { StatusDot } from "@geonosis/ui/components/status";
import { textVariants } from "@geonosis/ui/lib/typography";
import { cn } from "@geonosis/ui/lib/utils";
import { Trans } from "@lingui/react/macro";
import type { ReactNode } from "react";

const ROW = "flex min-h-10 items-center gap-2.5 px-3 py-2";

interface OpenDecisionProps {
	question: string;
	/** The question as a text that takes comments, or null. It stands under the
	 *  title, because nobody can select words in a button. */
	words: ReactNode;
	waiting: ReactNode;
	hasDraft: boolean;
	isOpen: boolean;
	/** Undefined for the only question, which cannot fold. */
	onOpenChange: ((isOpen: boolean) => void) | undefined;
	/** Keeps this question open when another one arrives. */
	onFocus: () => void;
	children: ReactNode;
}

export function OpenDecision({
	question,
	words,
	waiting,
	hasDraft,
	isOpen,
	onOpenChange,
	onFocus,
	children,
}: OpenDecisionProps) {
	const hasWords = isOpen && words !== null;
	const row = (
		<>
			<StatusDot tone="accent" decorative />
			<span className="flex min-w-0 flex-1 flex-col sm:flex-row sm:items-center sm:gap-4">
				<span
					className={
						hasWords
							? "sr-only"
							: cn(
									"min-w-0 flex-1 wrap-break-word",
									!isOpen &&
										textVariants({ size: "inherit", weight: "normal" }),
								)
					}
				>
					<InlineMarkdown source={question} />
				</span>{" "}
				<span
					className={cn(
						textVariants({ size: "caption", tone: "muted", weight: "normal" }),
						"min-w-0 truncate",
					)}
				>
					{hasDraft && !isOpen ? <Trans>Draft</Trans> : waiting}
				</span>
			</span>
		</>
	);
	return (
		<Collapsible open={isOpen} onOpenChange={onOpenChange}>
			<Heading
				size={isOpen ? "section" : "group"}
				className={onOpenChange ? undefined : ROW}
			>
				{onOpenChange ? (
					<CollapsibleTrigger
						className={cn(
							ROW,
							"w-full cursor-pointer rounded-md text-left outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset",
						)}
					>
						{row}
						<CollapsibleChevron className="text-muted-foreground" />
					</CollapsibleTrigger>
				) : (
					row
				)}
			</Heading>
			<CollapsibleContent keepMounted onFocus={onFocus}>
				<HeadingSection>
					{hasWords ? (
						<div
							className={cn(
								textVariants({ weight: "medium" }),
								"px-3 pb-2 sm:pl-7.5",
							)}
						>
							{words}
						</div>
					) : null}
					{children}
				</HeadingSection>
			</CollapsibleContent>
		</Collapsible>
	);
}
