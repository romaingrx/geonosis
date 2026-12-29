import { t } from "@lingui/core/macro";
import { type Editor, useEditorState } from "@tiptap/react";
import { BubbleMenu } from "@tiptap/react/menus";
import { type ComponentType, Fragment } from "react";
import {
	BoldIcon,
	BulletListIcon,
	Heading1Icon,
	Heading2Icon,
	Heading3Icon,
	InlineCodeIcon,
	ItalicIcon,
	NumberedListIcon,
	QuoteIcon,
	StrikethroughIcon,
	UnderlineIcon,
} from "../../icons";
import { ToolbarDivider, ToolButton } from "./tool-button";

interface Format {
	icon: ComponentType<{ className?: string }>;
	isActive: (editor: Editor) => boolean;
	toggle: (editor: Editor) => void;
}

const FORMATS = {
	bold: {
		icon: BoldIcon,
		isActive: (e) => e.isActive("bold"),
		toggle: (e) => e.chain().focus().toggleBold().run(),
	},
	italic: {
		icon: ItalicIcon,
		isActive: (e) => e.isActive("italic"),
		toggle: (e) => e.chain().focus().toggleItalic().run(),
	},
	underline: {
		icon: UnderlineIcon,
		isActive: (e) => e.isActive("underline"),
		toggle: (e) => e.chain().focus().toggleUnderline().run(),
	},
	strike: {
		icon: StrikethroughIcon,
		isActive: (e) => e.isActive("strike"),
		toggle: (e) => e.chain().focus().toggleStrike().run(),
	},
	code: {
		icon: InlineCodeIcon,
		isActive: (e) => e.isActive("code"),
		toggle: (e) => e.chain().focus().toggleCode().run(),
	},
	heading1: {
		icon: Heading1Icon,
		isActive: (e) => e.isActive("heading", { level: 1 }),
		toggle: (e) => e.chain().focus().toggleHeading({ level: 1 }).run(),
	},
	heading2: {
		icon: Heading2Icon,
		isActive: (e) => e.isActive("heading", { level: 2 }),
		toggle: (e) => e.chain().focus().toggleHeading({ level: 2 }).run(),
	},
	heading3: {
		icon: Heading3Icon,
		isActive: (e) => e.isActive("heading", { level: 3 }),
		toggle: (e) => e.chain().focus().toggleHeading({ level: 3 }).run(),
	},
	bulletList: {
		icon: BulletListIcon,
		isActive: (e) => e.isActive("bulletList"),
		toggle: (e) => e.chain().focus().toggleBulletList().run(),
	},
	orderedList: {
		icon: NumberedListIcon,
		isActive: (e) => e.isActive("orderedList"),
		toggle: (e) => e.chain().focus().toggleOrderedList().run(),
	},
	blockquote: {
		icon: QuoteIcon,
		isActive: (e) => e.isActive("blockquote"),
		toggle: (e) => e.chain().focus().toggleBlockquote().run(),
	},
} satisfies Record<string, Format>;

type FormatName = keyof typeof FORMATS;

/** The buttons of a format menu, in groups that a divider separates. */
export type FormatGroups = readonly (readonly FormatName[])[];

function formatLabel(name: FormatName): string {
	switch (name) {
		case "bold":
			return t`Bold`;
		case "italic":
			return t`Italic`;
		case "underline":
			return t`Underline`;
		case "strike":
			return t`Strikethrough`;
		case "code":
			return t`Inline code`;
		case "heading1":
			return t`Heading 1`;
		case "heading2":
			return t`Heading 2`;
		case "heading3":
			return t`Heading 3`;
		case "bulletList":
			return t`Bulleted list`;
		case "orderedList":
			return t`Numbered list`;
		case "blockquote":
			return t`Block quote`;
	}
}

interface FormatBubbleMenuProps {
	editor: Editor;
	/** Each format must exist in the schema of the editor. */
	groups: FormatGroups;
}

/** The format toolbar next to the selection. */
export function FormatBubbleMenu({ editor, groups }: FormatBubbleMenuProps) {
	const active = useEditorState({
		editor,
		selector: ({ editor: e }) =>
			new Set(groups.flat().filter((name) => FORMATS[name].isActive(e))),
	});

	return (
		<BubbleMenu
			editor={editor}
			className="flex items-center gap-0.5 rounded-md border bg-popover p-0.5 shadow-float"
		>
			{groups.map((group, index) => (
				<Fragment key={group.join(",")}>
					{index > 0 ? <ToolbarDivider /> : null}
					{group.map((name) => (
						<ToolButton
							key={name}
							active={active.has(name)}
							icon={FORMATS[name].icon}
							label={formatLabel(name)}
							onClick={() => FORMATS[name].toggle(editor)}
						/>
					))}
				</Fragment>
			))}
		</BubbleMenu>
	);
}
