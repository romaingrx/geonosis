import type { ReactNode } from "react";

export interface DetailLayoutProps {
	/** The sections. */
	children: ReactNode;
}

/** The sections of a record body or of one of its tabs, in one column.
 *  One-line sections, such as an empty section or a folded details grid,
 *  touch when they are direct children and next to each other, so they
 *  read as one list. */
export function DetailLayout({ children }: DetailLayoutProps) {
	return (
		<div
			data-slot="detail-layout"
			className="flex w-full min-w-0 flex-col gap-10 [&>[data-line]:not([data-open])+[data-line]:not([data-open])]:-mt-10"
		>
			{children}
		</div>
	);
}
