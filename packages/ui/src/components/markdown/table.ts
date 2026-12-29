import {
	type Editor,
	type Extensions,
	findParentNode,
	type JSONContent,
} from "@tiptap/core";
import {
	Table,
	TableCell,
	TableHeader,
	TableRow,
} from "@tiptap/extension-table";
import type { Node } from "@tiptap/pm/model";
import { Plugin, type Transaction } from "@tiptap/pm/state";

/** A cell of a Markdown table holds one line of text, and covers one cell. */
const singleCell = {
	colspan: { default: 1, parseHTML: () => 1 },
	rowspan: { default: 1, parseHTML: () => 1 },
};

const TextCell = TableCell.extend({
	content: "paragraph",
	addAttributes() {
		return { ...this.parent?.(), ...singleCell };
	},
});

const TextHeader = TableHeader.extend({
	content: "paragraph",
	addAttributes() {
		return { ...this.parent?.(), ...singleCell };
	},
});

/** The first row of a Markdown table is its header, no other row is one, and
 *  the header holds the alignment of each column. */
function fixCells(tr: Transaction, table: Node, tablePos: number): void {
	const { tableCell, tableHeader } = tr.doc.type.schema.nodes;
	const header = table.firstChild;
	table.descendants((cell, offset, row, column) => {
		if (row === table || row === null) return true;
		const type = row === header ? tableHeader : tableCell;
		const align: unknown = header?.maybeChild(column)?.attrs.align ?? null;
		if (cell.type !== type || cell.attrs.align !== align)
			tr.setNodeMarkup(tablePos + 1 + offset, type, { ...cell.attrs, align });
		return false;
	});
}

/** A line break in a cell is a `<br>`, because the row is one line. */
function withInlineBreaks(node: JSONContent): JSONContent {
	return node.type === "hardBreak"
		? { ...node, attrs: { inline: true } }
		: {
				...node,
				content: node.content?.map((child) => withInlineBreaks(child)),
			};
}

const findTable = findParentNode((node) => node.type.name === "table");
const findRow = findParentNode((node) => node.type.name === "tableRow");

/** Starts a paragraph past a table at the edge of the text, which has no line
 *  there for the caret. */
function leaveTable(editor: Editor, direction: "up" | "down"): boolean {
	const { doc, selection } = editor.state;
	const table = findTable(selection);
	const row = findRow(selection);
	if (!table || !row || !selection.empty) return false;
	const [edgeRow, atEdgeOfText, target] =
		direction === "down"
			? [
					table.node.lastChild,
					table.pos + table.node.nodeSize === doc.content.size,
					doc.content.size,
				]
			: [table.node.firstChild, table.pos === 0, 0];
	if (row.node !== edgeRow || !atEdgeOfText) return false;
	if (!editor.view.endOfTextblock(direction)) return false;
	return editor
		.chain()
		.insertContentAt(target, { type: "paragraph" })
		.setTextSelection(target + 1)
		.run();
}

const renderTable = Table.config.renderMarkdown;

const HeaderRowTable = Table.extend({
	renderMarkdown(node, helpers, context) {
		return (
			renderTable
				?.call(this, withInlineBreaks(node), helpers, context)
				.trim() ?? ""
		);
	},

	addKeyboardShortcuts() {
		return {
			...this.parent?.(),
			ArrowDown: () => leaveTable(this.editor, "down"),
			ArrowUp: () => leaveTable(this.editor, "up"),
		};
	},

	addProseMirrorPlugins() {
		return [
			...(this.parent?.() ?? []),
			new Plugin({
				appendTransaction(transactions, _, state) {
					if (!transactions.some(({ docChanged }) => docChanged)) return null;
					const { tr } = state;
					state.doc.descendants((node, pos) => {
						if (node.type.name === "table") fixCells(tr, node, pos);
						return !node.isTextblock;
					});
					return tr.docChanged ? tr : null;
				},
			}),
		];
	},
}).configure({ renderWrapper: true });

/** The tables that GitHub Markdown can hold. */
export const markdownTable: Extensions = [
	HeaderRowTable,
	TableRow,
	TextHeader,
	TextCell,
];
