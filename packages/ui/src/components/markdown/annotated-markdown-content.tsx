import { type JSONContent, Mark } from "@tiptap/core";
import { Fragment, memo, useMemo } from "react";
import { NotedWords, NoteStack } from "../text-notes";
import { annotateDocument, NOTED_MARK } from "./annotate-document";
import type { AnnotatedMarkdownProps } from "./annotated-markdown";
import { MARKDOWN_CLASS } from "./classes";
import {
	type Additions,
	readMarkdown,
	renderMarkdown,
} from "./markdown-content";

const NOTES: Additions = {
	extensions: [Mark.create({ name: NOTED_MARK })],
	marks: { [NOTED_MARK]: NotedWords },
};

interface BlocksProps {
	nodes: JSONContent[];
}

/** Each render of TipTap makes new elements, which ends the selection of a
 *  person. So equal blocks stay as they are. */
const Blocks = memo(
	function Blocks({ nodes }: BlocksProps) {
		return renderMarkdown({ type: "doc", content: nodes }, NOTES);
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
