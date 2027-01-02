import { Suspense } from "react";
import { lazyComponent } from "../../lib/lazy-component";
import type { TextNote } from "../text-notes";
import { MARKDOWN_CLASS } from "./classes";
import { markdownLine } from "./markdown-line";

const Content = lazyComponent(() =>
	import("./annotated-markdown-content").then(
		(module) => module.AnnotatedMarkdownContent,
	),
);

export interface AnnotatedMarkdownProps {
	source: string;
	notes: ReadonlyArray<TextNote>;
}

/** Shows a Markdown text as `MarkdownView` does, with notes on some of its
 *  words. */
export function AnnotatedMarkdown({ source, notes }: AnnotatedMarkdownProps) {
	return (
		<Suspense
			fallback={<p className={MARKDOWN_CLASS}>{markdownLine(source)}</p>}
		>
			<Content source={source} notes={notes} />
		</Suspense>
	);
}
