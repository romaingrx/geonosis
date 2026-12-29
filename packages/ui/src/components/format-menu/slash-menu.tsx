import { shift, size } from "@floating-ui/dom";
import { i18n } from "@geonosis/i18n";
import { t } from "@lingui/core/macro";
import { PluginKey } from "@tiptap/pm/state";
import type { Editor, Range } from "@tiptap/react";
import { Suggestion, type SuggestionMount } from "@tiptap/suggestion";
import { Fragment, useEffect, useEffectEvent, useId, useState } from "react";
import { rankBySearch } from "../../lib/command-filter";
import { formatShortcutChips } from "../../lib/shortcut-format";
import { textVariants } from "../../lib/typography";
import { cn } from "../../lib/utils";
import { KbdSequence } from "../../ui/kbd";
import {
	canApply,
	type FormatGroups,
	type FormatName,
	formatOf,
} from "./formats";

const VIEWPORT_MARGIN = 8;
const MAX_HEIGHT = 360;

/** Where a `/` stays text, because no block fits there. */
const ONLY_TEXT = ["code", "codeBlock", "table"];

/** What the person types after a `/`, from the `/` to the caret. */
interface SlashQuery {
	text: string;
	range: Range;
}

/** The groups on an empty search, else one group with the best match first. */
function matchingGroups(
	editor: Editor,
	groups: FormatGroups,
	search: string,
): FormatGroups {
	const allowed = groups.map((group) =>
		group.filter((name) => canApply(editor, name)),
	);
	const matches =
		search === ""
			? allowed
			: [
					rankBySearch(allowed.flat(), search, (name) => {
						const { label, keywords } = formatOf(name);
						return {
							value: i18n._(label),
							keywords: keywords && [i18n._(keywords)],
						};
					}).map(({ item }) => item),
				];
	return matches.filter((group) => group.length > 0);
}

interface SlashMenuProps {
	editor: Editor;
	groups: FormatGroups;
}

/** The blocks that a `/` inserts. The focus stays in the text, which names the
 *  highlighted block for a screen reader. */
export function SlashMenu({ editor, groups }: SlashMenuProps) {
	const id = useId();
	const [mount, setMount] = useState<{ on: SuggestionMount } | null>(null);
	const [query, setQuery] = useState<SlashQuery | null>(null);
	const [highlighted, setHighlighted] = useState<FormatName | null>(null);

	const matches = query ? matchingGroups(editor, groups, query.text) : [];
	const names = matches.flat();
	const current =
		names.find((name) => name === highlighted) ?? names[0] ?? null;
	const optionId = (name: FormatName) => `${id}-${name}`;

	const insert = (name: FormatName) => {
		if (!query) return;
		const chain = editor.chain().focus().deleteRange(query.range);
		formatOf(name).apply(chain).run();
	};

	const onKeyDown = useEffectEvent((event: KeyboardEvent): boolean => {
		if (current === null) return false;
		const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
		if (step !== undefined) {
			const next = names.indexOf(current) + step;
			setHighlighted(names.at(next % names.length) ?? null);
			return true;
		}
		// The page and the dialog around the editor also listen to `Escape`.
		if (event.key === "Escape") event.stopPropagation();
		if (event.key !== "Enter" && event.key !== "Tab") return false;
		insert(current);
		return true;
	});

	// oxlint-disable-next-line effects/no-direct-effect -- TipTap runs its plugins outside React.
	useEffect(() => {
		const key = new PluginKey("slashMenu");
		const plugin = Suggestion({
			editor,
			pluginKey: key,
			char: "/",
			allow: ({ editor: e }) =>
				e.isEditable && !ONLY_TEXT.some((name) => e.isActive(name)),
			floatingUi: {
				strategy: "fixed",
				middleware: [
					shift({ padding: VIEWPORT_MARGIN }),
					size({
						padding: VIEWPORT_MARGIN,
						apply: ({ availableHeight, elements }) => {
							elements.floating.style.maxHeight = `${Math.min(MAX_HEIGHT, availableHeight)}px`;
						},
					}),
				],
			},
			render: () => ({
				onStart: ({ mount: on, query: text, range }) => {
					setMount({ on });
					setHighlighted(null);
					setQuery({ text, range });
				},
				onUpdate: ({ query: text, range }) => setQuery({ text, range }),
				onExit: () => setQuery(null),
				onKeyDown: ({ event }) => onKeyDown(event),
			}),
		});
		// First, so that `Enter` picks a block before the text gets a new line.
		editor.registerPlugin(plugin, (own, others) => [own, ...others]);
		return () => {
			editor.unregisterPlugin(key);
		};
	}, [editor]);

	const activeId = current === null ? null : optionId(current);
	// oxlint-disable-next-line effects/no-direct-effect -- TipTap owns the element that has the focus.
	useEffect(() => {
		if (activeId === null) return;
		const element = editor.view.dom;
		element.setAttribute("aria-controls", id);
		element.setAttribute("aria-activedescendant", activeId);
		return () => {
			element.removeAttribute("aria-controls");
			element.removeAttribute("aria-activedescendant");
		};
	}, [editor, id, activeId]);

	if (mount === null || current === null) return null;
	return (
		<div
			ref={(element) => (element ? mount.on(element) : undefined)}
			id={id}
			// oxlint-disable-next-line jsx-a11y/prefer-tag-over-role -- a `select` takes the focus from the text.
			role="listbox"
			aria-label={t`Insert a block`}
			className="z-50 min-w-60 overflow-y-auto rounded-lg border bg-popover p-1 text-popover-foreground shadow-float"
		>
			{matches.map((group, index) => (
				<Fragment key={group.join(",")}>
					{index > 0 ? (
						// A list of options holds no separator.
						<div role="none" className="-mx-1 my-1 h-px bg-border" />
					) : null}
					{group.map((name) => (
						<SlashMenuItem
							key={name}
							id={optionId(name)}
							name={name}
							highlighted={name === current}
							onHighlight={() => setHighlighted(name)}
							onPick={() => insert(name)}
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
