import type { ReactNode } from "react";
import { textVariants } from "../../lib/typography";
import { cn } from "../../lib/utils";
import {
	Collapsible,
	CollapsibleContent,
	CollapsibleTrigger,
} from "../../ui/collapsible";
import { CollapsibleChevron } from "../collapsible-chevron";
import { useStay } from "./conversation";

const LINE = cn(
	textVariants({ tone: "muted", leading: "row" }),
	"flex min-h-6 max-w-full min-w-0 items-center gap-1.5 text-left",
);

interface DisclosureProps {
	slot: string;
	/** The line takes the whole width, for a word at its end. */
	wide?: boolean;
	line: ReactNode;
	children: ReactNode;
	open?: boolean;
	onOpenChange?: (isOpen: boolean) => void;
}

/** One quiet line that opens on more, without moving what the reader looks at. */
export function Disclosure({
	slot,
	wide = false,
	line,
	children,
	open,
	onOpenChange,
}: DisclosureProps) {
	const stay = useStay();
	return (
		<Collapsible
			data-slot={slot}
			open={open}
			onOpenChange={(isOpen) => {
				stay();
				onOpenChange?.(isOpen);
			}}
		>
			<CollapsibleTrigger
				className={cn(
					LINE,
					"-mx-1 cursor-pointer rounded-md px-1 transition-colors outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:min-h-11",
					wide && "w-full",
				)}
			>
				{line}
				<CollapsibleChevron />
			</CollapsibleTrigger>
			<CollapsibleContent>{children}</CollapsibleContent>
		</Collapsible>
	);
}
