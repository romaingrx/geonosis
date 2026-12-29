import { t } from "@lingui/core/macro";
import { type Editor, useEditorState } from "@tiptap/react";
import { BubbleMenu } from "@tiptap/react/menus";
import { useState } from "react";
import { EditIcon, UnlinkIcon } from "../../icons";
import { inlineLinkClass, textVariants } from "../../lib/typography";
import { cn } from "../../lib/utils";
import { LinkForm } from "./link-form";
import { MENU_CLASS, MENU_POSITION } from "./menu-frame";
import { ToolbarDivider, ToolButton } from "./tool-button";

/** Opens, changes or removes the link at the caret. A click on a link in an
 *  editor only moves the caret. */
export function LinkBubbleMenu({ editor }: { editor: Editor }) {
	const [editing, setEditing] = useState(false);
	const href = useEditorState({
		editor,
		selector: ({ editor: e }) => String(e.getAttributes("link").href ?? ""),
	});

	return (
		<BubbleMenu
			editor={editor}
			className={MENU_CLASS}
			options={{
				...MENU_POSITION,
				placement: "bottom-start",
				onHide: () => setEditing(false),
			}}
			shouldShow={({ editor: e, element }) =>
				e.isEditable &&
				e.state.selection.empty &&
				e.isActive("link") &&
				(e.isFocused || element.contains(document.activeElement))
			}
		>
			{editing ? (
				<LinkForm editor={editor} onClose={() => setEditing(false)} />
			) : (
				<>
					<a
						href={href}
						target="_blank"
						rel="noopener noreferrer nofollow"
						className={cn(
							textVariants(),
							inlineLinkClass,
							"max-w-64 truncate px-2",
						)}
					>
						{href}
					</a>
					<ToolbarDivider />
					<ToolButton
						icon={EditIcon}
						label={t`Edit the link`}
						onClick={() => setEditing(true)}
					/>
					<ToolButton
						icon={UnlinkIcon}
						label={t`Remove the link`}
						onClick={() =>
							editor.chain().focus().extendMarkRange("link").unsetLink().run()
						}
					/>
				</>
			)}
		</BubbleMenu>
	);
}
