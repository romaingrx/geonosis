import { shift, size } from "@floating-ui/dom";
import { i18n } from "@geonosis/i18n";
import { type Editor, Extension } from "@tiptap/core";
import { PluginKey } from "@tiptap/pm/state";
import {
	Suggestion,
	type SuggestionMount,
	type SuggestionProps,
} from "@tiptap/suggestion";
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
	/** Puts the menu next to the `/`. */
	mount: SuggestionMount;
	/** The blocks that fit what the person typed after the `/`. */
	groups: FormatGroups;
	/** The highlighted block: the one that the person chose while it still
	 *  fits, else the best match. */
	current: FormatName;
	choose: (name: FormatName) => void;
	/** Puts a block in place of the `/` and its search. */
	insert: (name: FormatName) => void;
}

interface SlashCommandOptions {
	groups: FormatGroups;
}

interface SlashCommandStorage {
	/** `null` while the menu is closed. */
	store: StoreApi<SlashState | null>;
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

/** The focus stays in the text, so the text names the highlighted block for a
 *  screen reader. */
function describeCurrent(editor: Editor, current?: FormatName) {
	const { dom } = editor.view;
	if (current === undefined) {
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
	addStorage: () => ({ store: createStore<SlashState | null>(() => null) }),

	onCreate() {
		this.storage.store.subscribe((state) =>
			describeCurrent(this.editor, state?.current),
		);
	},

	addProseMirrorPlugins() {
		const { editor, options } = this;
		const { store } = this.storage;
		return [
			Suggestion<never, FormatName>({
				editor,
				pluginKey: new PluginKey(this.name),
				char: "/",
				allow: ({ editor: e }) => !ONLY_TEXT.some((name) => e.isActive(name)),
				command: ({ editor: e, range, props: name }) =>
					formatOf(name).apply(e.chain().focus().deleteRange(range)).run(),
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
				render: () => {
					let chosen: FormatName | null = null;
					const choose = (name: FormatName) => {
						chosen = name;
						store.setState({ current: name });
					};
					const show = (props: SuggestionProps<never, FormatName>) => {
						const groups = matchingGroups(editor, options.groups, props.query);
						const names = groups.flat();
						const current = names.find((name) => name === chosen) ?? names[0];
						// Each update brings a new `mount`, which would mount the menu again.
						const mount = store.getState()?.mount ?? props.mount;
						store.setState(
							current
								? { mount, groups, current, choose, insert: props.command }
								: null,
						);
					};
					return {
						onStart: show,
						onUpdate: show,
						onExit: () => {
							chosen = null;
							store.setState(null);
						},
						onKeyDown: ({ event }) => {
							const state = store.getState();
							if (state === null) return false;
							const { groups, current, insert } = state;
							const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
							if (step !== undefined) {
								const names = groups.flat();
								const next = names.indexOf(current) + step;
								choose(names.at(next % names.length) ?? current);
								return true;
							}
							// The page and the dialog around the editor also listen to `Escape`.
							if (event.key === "Escape") event.stopPropagation();
							if (event.key !== "Enter" && event.key !== "Tab") return false;
							insert(current);
							return true;
						},
					};
				},
			}),
		];
	},
});
