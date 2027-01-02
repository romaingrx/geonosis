import { type JSONContent, Mark } from "@tiptap/core";
import type { Mark as MarkOfText } from "@tiptap/pm/model";
import { memo, type ReactNode, useMemo } from "react";
import { type AnnotatedTextProps, NotedText, NotedWords } from "../text-notes";
import {
	annotateDocument,
	NOTED_MARK,
	type NotedAttributes,
} from "./annotate-document";
import { MARKDOWN_CLASS } from "./classes";
import {
	type Additions,
	readMarkdown,
	renderMarkdown,
} from "./markdown-content";

function NotedMark({
	mark,
	children,
}: {
	mark: MarkOfText;
	children?: ReactNode;
}) {
	// oxlint-disable-next-line typescript/no-unsafe-type-assertion -- `annotateDocument` writes them, and TipTap has no type for the attributes of a mark.
	const attributes = mark.attrs as NotedAttributes;
	return <NotedWords {...attributes}>{children}</NotedWords>;
}

const NOTES: Additions = {
	extensions: [
		Mark.create({
			name: NOTED_MARK,
			addAttributes: () => ({ words: {}, isLink: {} }),
		}),
	],
	marks: { [NOTED_MARK]: NotedMark },
};

interface BlockProps {
	node: JSONContent;
}

/** Each render of TipTap makes new elements, which ends the selection of a
 *  person. So equal blocks stay as they are. */
const Block = memo(
	function Block({ node }: BlockProps) {
		return renderMarkdown({ type: "doc", content: [node] }, NOTES);
	},
	(before, after) => JSON.stringify(before.node) === JSON.stringify(after.node),
);

export function AnnotatedMarkdownContent({
	source,
	notes,
	...shown
}: AnnotatedTextProps) {
	const document = useMemo(() => readMarkdown(source), [source]);
	const { blocks, placed } = annotateDocument(document, notes);
	return (
		<NotedText placed={placed} {...shown}>
			<div data-slot="markdown-view" className={MARKDOWN_CLASS}>
				{blocks.map((node, index) => (
					// oxlint-disable-next-line react/no-array-index-key -- A block has no other name than its place.
					<Block key={index} node={node} />
				))}
			</div>
		</NotedText>
	);
}
