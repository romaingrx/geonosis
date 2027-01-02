import type { JSONContent } from "@tiptap/core";
import { Fragment, memo, useMemo } from "react";
import { NoteStack } from "../text-notes";
import { annotateDocument } from "./annotate-document";
import type { AnnotatedMarkdownProps } from "./annotated-markdown";
import { MARKDOWN_CLASS } from "./classes";
import { readMarkdown, renderMarkdown } from "./markdown-content";

interface BlocksProps {
	nodes: JSONContent[];
}

/** Each render of TipTap makes new elements, which ends the selection of a
 *  person. So equal blocks stay as they are. */
const Blocks = memo(
	function Blocks({ nodes }: BlocksProps) {
		return renderMarkdown({ type: "doc", content: nodes });
	},
	(before, after) =>
		JSON.stringify(before.nodes) === JSON.stringify(after.nodes),
);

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
						<Blocks nodes={nodes} />
					</div>
					<NoteStack notes={ending} />
				</Fragment>
			))}
			<NoteStack notes={lost} areLost />
		</>
	);
}
