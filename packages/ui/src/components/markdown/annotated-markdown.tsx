import { Suspense } from "react";
import { lazyComponent } from "../../lib/lazy-component";
import type { AnnotatedTextProps } from "../text-notes";
import { MARKDOWN_CLASS } from "./classes";
import { markdownLine } from "./markdown-line";

const Content = lazyComponent(() =>
	import("./annotated-markdown-content").then(
		(module) => module.AnnotatedMarkdownContent,
	),
);

/** Shows a Markdown text as `MarkdownView` does, with notes on some of its
 *  words. */
export function AnnotatedMarkdown(props: AnnotatedTextProps) {
	return (
		<Suspense
			fallback={<p className={MARKDOWN_CLASS}>{markdownLine(props.source)}</p>}
		>
			<Content {...props} />
		</Suspense>
	);
}
