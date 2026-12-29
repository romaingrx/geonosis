import { Suspense } from "react";
import { lazyComponent } from "../../lib/lazy-component";
import { cn } from "../../lib/utils";
import { NoValue } from "../../value/no-value";
import { MARKDOWN_CLASS } from "./classes";
import { markdownLine } from "./markdown-line";

// TipTap must stay out of the code of the first paint.
const Content = lazyComponent(() =>
	import("./markdown-content").then((module) => module.MarkdownContent),
);

export interface MarkdownViewProps {
	source: string | null | undefined;
	className?: string;
}

/** Shows a Markdown text as the editor does, without an editor. The words
 *  show at once, and their layout follows with the code of TipTap. */
export function MarkdownView({ source, className }: MarkdownViewProps) {
	if (!source) return <NoValue className={className} />;
	return (
		<div data-slot="markdown-view" className={cn(MARKDOWN_CLASS, className)}>
			<Suspense fallback={<p>{markdownLine(source)}</p>}>
				<Content source={source} />
			</Suspense>
		</div>
	);
}
