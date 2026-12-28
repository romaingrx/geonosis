import type { ReactNode } from "react";
import { cn } from "../../lib/utils";

interface SelectableListProps {
	children: ReactNode;
	className?: string;
}

/** Vertical stack of {@link SelectableRow}s with the shared spacing. */
export function SelectableList({ children, className }: SelectableListProps) {
	return (
		<div
			data-slot="selectable-list"
			className={cn("flex flex-col gap-2", className)}
		>
			{children}
		</div>
	);
}
