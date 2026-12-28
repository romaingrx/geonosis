import type { ReactNode } from "react";
import { cn } from "../../lib/utils";
import { Button } from "../../ui/button";

export interface ShowMoreButtonProps {
	expanded: boolean;
	onToggle: () => void;
	/** "Show 3 more parties" while closed, "Show fewer parties" while open. */
	children: ReactNode;
	className?: string;
}

/** The quiet button under a short list that shows the rest of it. The
 *  negative margin equals the padding, so its text lines up with the
 *  section title and the rows above it. */
export function ShowMoreButton({
	expanded,
	onToggle,
	children,
	className,
}: ShowMoreButtonProps) {
	return (
		<Button
			type="button"
			variant="ghost"
			aria-expanded={expanded}
			data-slot="show-more-button"
			className={cn("-ml-3 w-fit px-3 text-muted-foreground", className)}
			onClick={onToggle}
		>
			{children}
		</Button>
	);
}
