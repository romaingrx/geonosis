import { Suspense } from "react";
import { lazyComponent } from "../../lib/lazy-component";
import { NoValue } from "../../value/no-value";
import { MARKDOWN_CLASS } from "./classes";
import { markdownLine } from "./markdown-line";

const Content = lazyComponent(() =>
	import("./markdown-diff-content").then(
		(module) => module.MarkdownDiffContent,
	),
);

export interface MarkdownDiffProps {
	before: string;
	after: string;
}

/** Shows a Markdown text as `MarkdownView` does, with the words that were
 *  added and removed. */
export function MarkdownDiff({ before, after }: MarkdownDiffProps) {
	if (before === "" && after === "") return <NoValue />;
	return (
		<div data-slot="markdown-diff" className={MARKDOWN_CLASS}>
			<Suspense fallback={<p>{markdownLine(after)}</p>}>
				<Content before={before} after={after} />
			</Suspense>
		</div>
	);
}
