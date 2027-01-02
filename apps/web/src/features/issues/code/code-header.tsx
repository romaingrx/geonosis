import type { PartDifference } from "@geonosis/logic/issues";
import { SurfaceTitle } from "@geonosis/ui/components/heading";
import { InlineMarkdown } from "@geonosis/ui/components/markdown";
import { MetaRow } from "@geonosis/ui/patterns/meta-row";
import type { ReactNode } from "react";
import { CommitValue } from "../../../components/commit-value";
import { SourceLink } from "./source-link";

interface CodeHeaderProps {
	/** The title of the issue, for a part without its own. */
	issue: string;
	/** Undefined when there is no code to show. */
	part?: PartDifference | undefined;
	/** The controls of the page. */
	children?: ReactNode;
}

export function CodeHeader({ issue, part, children }: CodeHeaderProps) {
	return (
		<header className="flex flex-wrap items-center gap-x-4 gap-y-3 border-b px-4 py-3 md:px-6">
			<div className="flex min-w-0 flex-1 basis-72 flex-col gap-1">
				<SurfaceTitle size="page">
					<InlineMarkdown source={part?.title ?? issue} />
				</SurfaceTitle>
				{part ? (
					<MetaRow>
						{part.repo}
						<CommitValue commit={part.head} />
						<SourceLink difference={part} />
					</MetaRow>
				) : null}
			</div>
			{children}
		</header>
	);
}
