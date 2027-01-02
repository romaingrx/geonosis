import type { ReactNode } from "react";
import { Disclosure } from "./disclosure";

interface WorkProps {
	/** What was done, in one line. */
	summary: ReactNode;
	open: boolean;
	onOpenChange: (isOpen: boolean) => void;
	/** The steps: {@link Step} items. */
	children: ReactNode;
}

/** The work between a message and its answer. Closed, it is one line. */
export function Work({ summary, open, onOpenChange, children }: WorkProps) {
	return (
		<Disclosure
			slot="conversation-work"
			line={<span className="min-w-0 text-pretty">{summary}</span>}
			open={open}
			onOpenChange={onOpenChange}
		>
			<ol className="mt-1.5 ml-1 flex flex-col gap-1 border-l pl-3.5">
				{children}
			</ol>
		</Disclosure>
	);
}
