import { textVariants } from "@geonosis/ui/lib/typography";
import { MetaRow } from "@geonosis/ui/patterns/meta-row";
import type { ReactNode } from "react";

interface LineStoryProps {
	title: ReactNode;
	/** Its facts, with a dot between them. */
	children: ReactNode;
}

/** Why a line is there, in one sentence and its facts. */
export function LineStory({ title, children }: LineStoryProps) {
	return (
		<div className="flex flex-col gap-1 pointer-coarse:gap-6">
			<p className={textVariants()}>{title}</p>
			{/* Keeps 44 px between the links of two lines, for a finger. */}
			<MetaRow className="pointer-coarse:*:gap-y-6">{children}</MetaRow>
		</div>
	);
}
