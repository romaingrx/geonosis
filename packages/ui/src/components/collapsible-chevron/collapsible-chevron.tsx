import { ChevronDownIcon } from "../../icons";
import { cn } from "../../lib/utils";

export interface CollapsibleChevronProps {
	/** The size and the color of the glyph. */
	className?: string;
}

/** The chevron inside a disclosure button: it points right while the
 *  panel is closed and down while it is open. It reads `aria-expanded`
 *  from the button, so it needs no `group` class. */
export function CollapsibleChevron({ className }: CollapsibleChevronProps) {
	return (
		<ChevronDownIcon
			aria-hidden
			data-slot="collapsible-chevron"
			className={cn(
				"size-4 shrink-0 -rotate-90 transition-transform duration-160 ease-standard in-aria-expanded:rotate-0",
				className,
			)}
		/>
	);
}
