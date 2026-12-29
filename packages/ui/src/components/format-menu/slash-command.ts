import { shift, size } from "@floating-ui/dom";
import { i18n } from "@geonosis/i18n";
import { type Editor, Extension, type Range } from "@tiptap/core";
import { PluginKey } from "@tiptap/pm/state";
import { Suggestion, type SuggestionMount } from "@tiptap/suggestion";
import { createStore, type StoreApi } from "zustand";
import { rankBySearch } from "../../lib/command-filter";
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

interface SlashState {
	/** Puts the menu next to the `/`. `null` while the menu is closed. */
	mount: SuggestionMount | null;
	/** From the `/` to the caret. */
	range: Range | null;
	/** The blocks that fit what the person typed after the `/`. */
	groups: FormatGroups;
	/** The highlighted block. */
	current: FormatName | null;
}

const CLOSED: SlashState = {
	mount: null,
	range: null,
	groups: [],
	current: null,
};

interface SlashCommandOptions {
	groups: FormatGroups;
}

interface SlashCommandStorage {
	store: StoreApi<SlashState>;
}

declare module "@tiptap/core" {
	interface Storage {
		slashCommand: SlashCommandStorage;
	}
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

export function optionId(editor: Editor, name: FormatName): string {
	return `${editor.instanceId}-${name}`;
}

/** Puts a block in place of the `/` and its search. */
export function insertBlock(editor: Editor, name: FormatName) {
	const { range } = editor.storage.slashCommand.store.getState();
	if (!range) return;
	const chain = editor.chain().focus().deleteRange(range);
	formatOf(name).apply(chain).run();
}

/** The focus stays in the text, so the text names the highlighted block for a
 *  screen reader. */
function describeCurrent(editor: Editor, current: FormatName | null) {
	const { dom } = editor.view;
	if (current === null) {
		dom.removeAttribute("aria-controls");
		dom.removeAttribute("aria-activedescendant");
		return;
	}
	dom.setAttribute("aria-controls", editor.instanceId);
	dom.setAttribute("aria-activedescendant", optionId(editor, current));
}

/** Finds the blocks for a `/`, and gives its keys to `SlashMenu`. */
export const SlashCommand = Extension.create<
	SlashCommandOptions,
	SlashCommandStorage
>({
	name: "slashCommand",
	// `Enter` picks a block before the text gets a new line.
	priority: 1000,

	addOptions: () => ({ groups: [] }),
	addStorage: () => ({ store: createStore(() => CLOSED) }),

	onCreate() {
		this.storage.store.subscribe(({ current }) =>
			describeCurrent(this.editor, current),
		);
	},

	addProseMirrorPlugins() {
		const { editor, options } = this;
		const { store } = this.storage;
		const search = (text: string, highlighted: FormatName | null) => {
			const groups = matchingGroups(editor, options.groups, text);
			const names = groups.flat();
			const current =
				names.find((name) => name === highlighted) ?? names[0] ?? null;
			return { groups, current };
		};
		return [
			Suggestion({
				editor,
				pluginKey: new PluginKey(this.name),
				char: "/",
				allow: ({ editor: e }) => !ONLY_TEXT.some((name) => e.isActive(name)),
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
					onStart: ({ mount, range, query }) =>
						store.setState({ mount, range, ...search(query, null) }),
					onUpdate: ({ range, query }) =>
						store.setState(({ current }) => ({
							range,
							...search(query, current),
						})),
					onExit: () => store.setState(CLOSED),
					onKeyDown: ({ event }) => {
						const { groups, current } = store.getState();
						if (current === null) return false;
						const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
						if (step !== undefined) {
							const names = groups.flat();
							const next = names.indexOf(current) + step;
							store.setState({ current: names.at(next % names.length) });
							return true;
						}
						// The page and the dialog around the editor also listen to `Escape`.
						if (event.key === "Escape") event.stopPropagation();
						if (event.key !== "Enter" && event.key !== "Tab") return false;
						insertBlock(editor, current);
						return true;
					},
				}),
			}),
		];
	},
});
