import { i18n } from "@geonosis/i18n";
import { t } from "@lingui/core/macro";
import { type Editor, useEditorState } from "@tiptap/react";
import { Fragment, useState } from "react";
import { LinkIcon } from "../../icons";
import { EditorMenu } from "./editor-menu";
import { canApply, type FormatGroups, formatOf } from "./formats";
import { LinkForm } from "./link-form";
import { ToolbarDivider, ToolButton } from "./tool-button";

interface FormatBubbleMenuProps {
	editor: Editor;
	groups: FormatGroups;
}

function selectsText({ state: { doc, selection } }: Editor): boolean {
	return doc.textBetween(selection.from, selection.to).length > 0;
}

/** The format toolbar next to the selection. */
export function FormatBubbleMenu({ editor, groups }: FormatBubbleMenuProps) {
	const [linking, setLinking] = useState(false);
	const state = useEditorState({
		editor,
		selector: ({ editor: e }) => {
			const names = groups.flat();
			return {
				active: names.filter((name) => formatOf(name).isActive?.(e)),
				refused: names.filter((name) => !canApply(e, name)),
				link: e.isActive("link"),
				canLink: e.can().setLink({ href: "https://example.com" }),
			};
		},
	});

	return (
		<EditorMenu
			editor={editor}
			name="formatMenu"
			label={t`Format`}
			isFor={selectsText}
			onHide={() => setLinking(false)}
		>
			{linking ? (
				<LinkForm editor={editor} onClose={() => setLinking(false)} />
			) : (
				<>
					{groups.map((group) => (
						<Fragment key={group.join(",")}>
							{group.map((name) => {
								const { icon, label, shortcut, apply } = formatOf(name);
								return (
									<ToolButton
										key={name}
										active={state.active.includes(name)}
										disabled={state.refused.includes(name)}
										icon={icon}
										label={i18n._(label)}
										shortcut={shortcut}
										onClick={() => apply(editor.chain().focus()).run()}
									/>
								);
							})}
							<ToolbarDivider />
						</Fragment>
					))}
					<ToolButton
						active={state.link}
						disabled={!state.canLink}
						icon={LinkIcon}
						label={t`Link`}
						onClick={() => setLinking(true)}
					/>
				</>
			)}
		</EditorMenu>
	);
}
