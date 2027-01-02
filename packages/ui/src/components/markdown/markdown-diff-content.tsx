import { Mark, Node } from "@tiptap/core";
import type * as Model from "@tiptap/pm/model";
import { type ReactNode, useMemo } from "react";
import { ChangeScope, ScopedChange } from "./change-scope";
import { diffDocument } from "./diff-document";
import { BLOCK_OF, type Change, DELETED, INSERTED } from "./diff-words";
import {
	type Additions,
	readMarkdown,
	renderMarkdown,
} from "./markdown-content";
import type { MarkdownDiffProps } from "./markdown-diff";

const addAttributes = () => ({ change: {} });

const markOf = (kind: Change) =>
	function ChangedWords(props: { mark: Model.Mark; children?: ReactNode }) {
		const number: unknown = props.mark.attrs["change"];
		return (
			<ScopedChange kind={kind} number={number}>
				{props.children}
			</ScopedChange>
		);
	};

const blockOf = (kind: Change) =>
	function ChangedBlock(props: { node: Model.Node; children?: ReactNode }) {
		const number: unknown = props.node.attrs["change"];
		return (
			<ScopedChange kind={kind} number={number}>
				{props.children}
			</ScopedChange>
		);
	};

const CHANGES: Additions = {
	extensions: ([INSERTED, DELETED] as const).flatMap((kind) => [
		Mark.create({ name: kind, addAttributes }),
		Node.create({
			name: BLOCK_OF[kind],
			group: "block",
			content: "block+",
			addAttributes,
		}),
	]),
	nodes: {
		[BLOCK_OF[INSERTED]]: blockOf(INSERTED),
		[BLOCK_OF[DELETED]]: blockOf(DELETED),
	},
	marks: { [INSERTED]: markOf(INSERTED), [DELETED]: markOf(DELETED) },
};

export function MarkdownDiffContent({
	before,
	after,
}: Pick<MarkdownDiffProps, "before" | "after">) {
	const words = useMemo(
		() =>
			renderMarkdown(
				diffDocument(readMarkdown(before), readMarkdown(after)),
				CHANGES,
			),
		[before, after],
	);
	return <ChangeScope>{words}</ChangeScope>;
}
