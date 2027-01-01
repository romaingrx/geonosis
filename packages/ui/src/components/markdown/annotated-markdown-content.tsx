import { Fragment, useMemo } from "react";
import { NoteStack } from "../text-notes";
import { annotateDocument } from "./annotate-document";
import type { AnnotatedMarkdownProps } from "./annotated-markdown";
import { MARKDOWN_CLASS } from "./classes";
import { readMarkdown, renderMarkdown } from "./markdown-content";

/** The notes stand outside the Markdown, so its look does not reach them. */
export function AnnotatedMarkdownContent({
	source,
	notes,
}: AnnotatedMarkdownProps) {
	const document = useMemo(() => readMarkdown(source), [source]);
	const { passages, lost } = annotateDocument(document, notes);
	return (
		<>
			{passages.map(({ last, nodes, notes: ending }) => (
				<Fragment key={last}>
					<div data-slot="markdown-view" className={MARKDOWN_CLASS}>
						{renderMarkdown({ type: "doc", content: nodes })}
					</div>
					<NoteStack notes={ending} />
				</Fragment>
			))}
			<NoteStack notes={lost} />
		</>
	);
}
