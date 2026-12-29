import { t } from "@lingui/core/macro";
import { findParentNode } from "@tiptap/core";
import type { Editor } from "@tiptap/react";
import {
	AddColumnIcon,
	AddRowIcon,
	DeleteColumnIcon,
	DeleteIcon,
	DeleteRowIcon,
} from "../../icons";
import { EditorMenu } from "./editor-menu";
import { ToolbarDivider, ToolButton } from "./tool-button";

const findTable = findParentNode((node) => node.type.name === "table");

function tableElement(editor: Editor): HTMLElement | null {
	const table = findTable(editor.state.selection);
	const element = table && editor.view.nodeDOM(table.pos);
	return element instanceof HTMLElement ? element : null;
}

/** Changes the rows and the columns of the table at the caret. */
export function TableBubbleMenu({ editor }: { editor: Editor }) {
	return (
		<EditorMenu
			editor={editor}
			name="tableMenu"
			label={t`Table`}
			isFor={(e) => e.state.selection.empty && e.isActive("table")}
			placement="top-end"
			anchor={() => tableElement(editor)}
		>
			<ToolButton
				icon={AddRowIcon}
				label={t`Add a row below`}
				onClick={() => editor.chain().focus().addRowAfter().run()}
			/>
			<ToolButton
				icon={AddColumnIcon}
				label={t`Add a column to the right`}
				onClick={() => editor.chain().focus().addColumnAfter().run()}
			/>
			<ToolbarDivider />
			<ToolButton
				icon={DeleteRowIcon}
				label={t`Delete the row`}
				onClick={() => editor.chain().focus().deleteRow().run()}
			/>
			<ToolButton
				icon={DeleteColumnIcon}
				label={t`Delete the column`}
				onClick={() => editor.chain().focus().deleteColumn().run()}
			/>
			<ToolButton
				icon={DeleteIcon}
				label={t`Delete the table`}
				onClick={() => editor.chain().focus().deleteTable().run()}
			/>
		</EditorMenu>
	);
}
