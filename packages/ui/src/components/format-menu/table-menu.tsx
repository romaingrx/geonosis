import { t } from "@lingui/core/macro";
import { findParentNode } from "@tiptap/core";
import type { Editor } from "@tiptap/react";
import { BubbleMenu } from "@tiptap/react/menus";
import {
	AddColumnIcon,
	AddRowIcon,
	DeleteColumnIcon,
	DeleteIcon,
	DeleteRowIcon,
} from "../../icons";
import { MENU_CLASS, MENU_POSITION } from "./menu-frame";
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
		<BubbleMenu
			editor={editor}
			className={MENU_CLASS}
			options={{ ...MENU_POSITION, placement: "top-end" }}
			getReferencedVirtualElement={() => tableElement(editor)}
			shouldShow={({ editor: e, element }) =>
				e.isEditable &&
				e.state.selection.empty &&
				e.isActive("table") &&
				(e.isFocused || element.contains(document.activeElement))
			}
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
		</BubbleMenu>
	);
}
