import type { MessageDescriptor } from "@lingui/core";
import { msg } from "@lingui/core/macro";
import {
	type ChainedCommands,
	CommandManager,
	type Editor,
} from "@tiptap/core";
import type { ComponentType } from "react";
import {
	BoldIcon,
	BulletListIcon,
	CodeBlockIcon,
	DividerIcon,
	Heading1Icon,
	Heading2Icon,
	Heading3Icon,
	InlineCodeIcon,
	ItalicIcon,
	NumberedListIcon,
	QuoteIcon,
	StrikethroughIcon,
	TableIcon,
	TaskListIcon,
} from "../../icons";
import type { Shortcut } from "../../lib/shortcut-format";

interface Format {
	icon: ComponentType<{ className?: string }>;
	label: MessageDescriptor;
	/** Other words that find the format in the slash menu. */
	keywords?: MessageDescriptor;
	/** The key that the TipTap extension of the format binds. */
	shortcut?: Shortcut;
	/** Leave it out for a format that only inserts. */
	isActive?: (editor: Editor) => boolean;
	apply: (chain: ChainedCommands) => ChainedCommands;
}

/** Every format of the editors. The toolbar and the slash menu show the ones
 *  that an editor names, so a new format is one entry here. */
const FORMATS = {
	bold: {
		icon: BoldIcon,
		label: msg`Bold`,
		shortcut: "Mod+B",
		isActive: (editor) => editor.isActive("bold"),
		apply: (chain) => chain.toggleBold(),
	},
	italic: {
		icon: ItalicIcon,
		label: msg`Italic`,
		shortcut: "Mod+I",
		isActive: (editor) => editor.isActive("italic"),
		apply: (chain) => chain.toggleItalic(),
	},
	strike: {
		icon: StrikethroughIcon,
		label: msg`Strikethrough`,
		shortcut: "Mod+Shift+S",
		isActive: (editor) => editor.isActive("strike"),
		apply: (chain) => chain.toggleStrike(),
	},
	code: {
		icon: InlineCodeIcon,
		label: msg`Inline code`,
		shortcut: "Mod+E",
		isActive: (editor) => editor.isActive("code"),
		apply: (chain) => chain.toggleCode(),
	},
	heading1: {
		icon: Heading1Icon,
		label: msg`Heading 1`,
		keywords: msg`title`,
		shortcut: "Mod+Alt+1",
		isActive: (editor) => editor.isActive("heading", { level: 1 }),
		apply: (chain) => chain.toggleHeading({ level: 1 }),
	},
	heading2: {
		icon: Heading2Icon,
		label: msg`Heading 2`,
		keywords: msg`title`,
		shortcut: "Mod+Alt+2",
		isActive: (editor) => editor.isActive("heading", { level: 2 }),
		apply: (chain) => chain.toggleHeading({ level: 2 }),
	},
	heading3: {
		icon: Heading3Icon,
		label: msg`Heading 3`,
		keywords: msg`title`,
		shortcut: "Mod+Alt+3",
		isActive: (editor) => editor.isActive("heading", { level: 3 }),
		apply: (chain) => chain.toggleHeading({ level: 3 }),
	},
	bulletList: {
		icon: BulletListIcon,
		label: msg`Bulleted list`,
		shortcut: "Mod+Shift+8",
		isActive: (editor) => editor.isActive("bulletList"),
		apply: (chain) => chain.toggleBulletList(),
	},
	orderedList: {
		icon: NumberedListIcon,
		label: msg`Numbered list`,
		shortcut: "Mod+Shift+7",
		isActive: (editor) => editor.isActive("orderedList"),
		apply: (chain) => chain.toggleOrderedList(),
	},
	taskList: {
		icon: TaskListIcon,
		label: msg`Checklist`,
		keywords: msg`to-do task`,
		shortcut: "Mod+Shift+9",
		isActive: (editor) => editor.isActive("taskList"),
		apply: (chain) => chain.toggleTaskList(),
	},
	blockquote: {
		icon: QuoteIcon,
		label: msg`Block quote`,
		shortcut: "Mod+Shift+B",
		isActive: (editor) => editor.isActive("blockquote"),
		apply: (chain) => chain.toggleBlockquote(),
	},
	codeBlock: {
		icon: CodeBlockIcon,
		label: msg`Code block`,
		shortcut: "Mod+Alt+C",
		isActive: (editor) => editor.isActive("codeBlock"),
		apply: (chain) => chain.toggleCodeBlock(),
	},
	table: {
		icon: TableIcon,
		label: msg`Table`,
		apply: (chain) =>
			chain.insertTable({ rows: 3, cols: 3, withHeaderRow: true }),
	},
	divider: {
		icon: DividerIcon,
		label: msg`Divider`,
		keywords: msg`line rule`,
		apply: (chain) => chain.setHorizontalRule(),
	},
} satisfies Record<string, Format>;

export type FormatName = keyof typeof FORMATS;

/** Formats in groups that a divider separates. Each one must exist in the
 *  schema of the editor. */
export type FormatGroups = readonly (readonly FormatName[])[];

export function formatOf(name: FormatName): Format {
	return FORMATS[name];
}

/** Runs the format on a copy of the state, because `editor.can()` refuses a
 *  command that clears the block first, such as a heading to a list. */
export function canApply(editor: Editor, name: FormatName): boolean {
	const trial = new CommandManager({ editor, state: editor.state });
	return formatOf(name).apply(trial.chain()).run();
}
