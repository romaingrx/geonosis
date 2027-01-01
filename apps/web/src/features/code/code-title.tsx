import type { PartDifference } from "@geonosis/logic/issues";
import { SurfaceTitle } from "@geonosis/ui/components/heading";
import { InlineMarkdown } from "@geonosis/ui/components/markdown";
import { MetaRow } from "@geonosis/ui/patterns/meta-row";
import { CommitValue } from "../../components/commit-value";
import { GitHubLink } from "./github-link";

interface CodeTitleProps {
	/** The title of the issue, for a part without its own. */
	issue: string;
	/** Undefined until it is loaded. */
	part: PartDifference | undefined;
}

export function CodeTitle({ issue, part }: CodeTitleProps) {
	return (
		<div className="flex min-w-0 flex-1 basis-72 flex-col gap-1">
			<SurfaceTitle size="page">
				<InlineMarkdown source={part?.title ?? issue} />
			</SurfaceTitle>
			{part ? (
				<MetaRow>
					{part.repo}
					<CommitValue commit={part.head} />
					<GitHubLink difference={part} />
				</MetaRow>
			) : null}
		</div>
	);
}
