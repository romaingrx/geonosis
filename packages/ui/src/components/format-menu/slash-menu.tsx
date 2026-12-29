import { i18n } from "@geonosis/i18n";
import { t } from "@lingui/core/macro";
import type { Editor } from "@tiptap/react";
import { Fragment } from "react";
import { useStore } from "zustand";
import { formatShortcutChips } from "../../lib/shortcut-format";
import { textVariants } from "../../lib/typography";
import { cn } from "../../lib/utils";
import { KbdSequence } from "../../ui/kbd";
import { type FormatName, formatOf } from "./formats";
import { insertBlock, optionId } from "./slash-command";

/** The blocks that a `/` inserts, in an editor with the `SlashCommand`
 *  extension. */
export function SlashMenu({ editor }: { editor: Editor }) {
	const { store } = editor.storage.slashCommand;
	const { mount, groups, current } = useStore(store);

	if (mount === null || current === null) return null;
	return (
		<div
			ref={(element) => (element ? mount(element) : undefined)}
			id={editor.instanceId}
			// oxlint-disable-next-line jsx-a11y/prefer-tag-over-role -- a `select` takes the focus from the text.
			role="listbox"
			aria-label={t`Insert a block`}
			className="z-50 min-w-60 overflow-y-auto rounded-lg border bg-popover p-1 text-popover-foreground shadow-float"
		>
			{groups.map((group, index) => (
				<Fragment key={group.join(",")}>
					{index > 0 ? (
						// A list of options holds no separator.
						<div role="none" className="-mx-1 my-1 h-px bg-border" />
					) : null}
					{group.map((name) => (
						<SlashMenuItem
							key={name}
							id={optionId(editor, name)}
							name={name}
							highlighted={name === current}
							onHighlight={() => store.setState({ current: name })}
							onPick={() => insertBlock(editor, name)}
						/>
					))}
				</Fragment>
			))}
		</div>
	);
}

interface SlashMenuItemProps {
	id: string;
	name: FormatName;
	highlighted: boolean;
	onHighlight: () => void;
	onPick: () => void;
}

function SlashMenuItem({
	id,
	name,
	highlighted,
	onHighlight,
	onPick,
}: SlashMenuItemProps) {
	const { icon: Icon, label, shortcut } = formatOf(name);
	return (
		// oxlint-disable-next-line jsx-a11y/click-events-have-key-events -- the keys go to the text, which has the focus.
		<div
			ref={(element) => {
				if (highlighted) element?.scrollIntoView({ block: "nearest" });
			}}
			id={id}
			// oxlint-disable-next-line jsx-a11y/prefer-tag-over-role -- an `option` needs a `select`, which takes the focus from the text.
			role="option"
			tabIndex={-1}
			aria-selected={highlighted}
			// The text keeps the focus and the selection.
			onMouseDown={(event) => event.preventDefault()}
			onMouseMove={onHighlight}
			onClick={onPick}
			className={cn(
				textVariants(),
				"flex h-row cursor-default items-center gap-2.5 rounded-md px-2 select-none aria-selected:bg-accent aria-selected:text-accent-foreground",
			)}
		>
			<Icon className="size-4 shrink-0 text-muted-foreground" />
			<span className="flex-1 truncate">{i18n._(label)}</span>
			{shortcut ? <KbdSequence chips={formatShortcutChips(shortcut)} /> : null}
		</div>
	);
}
