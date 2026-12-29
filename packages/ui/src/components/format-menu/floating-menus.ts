import { type Editor, Extension } from "@tiptap/core";
import { Plugin } from "@tiptap/pm/state";

interface FloatingMenusStorage {
	/** The toolbar of each menu that shows, the last one on top. */
	open: Map<string, HTMLElement>;
	/** The menus that a person closed, until the selection changes. */
	dismissed: Set<string>;
	resized?: ResizeObserver;
}

declare module "@tiptap/core" {
	interface Storage {
		floatingMenus: FloatingMenusStorage;
	}
}

export function showMenu(editor: Editor, name: string, toolbar: HTMLElement) {
	const { open, resized } = editor.storage.floatingMenus;
	open.set(name, toolbar);
	resized?.observe(toolbar);
}

export function hideMenu(editor: Editor, name: string) {
	const { open, resized } = editor.storage.floatingMenus;
	const toolbar = open.get(name);
	if (toolbar) resized?.unobserve(toolbar);
	open.delete(name);
}

export function isDismissed(editor: Editor, name: string): boolean {
	return editor.storage.floatingMenus.dismissed.has(name);
}

export function dismissMenu(editor: Editor, name: string) {
	editor.storage.floatingMenus.dismissed.add(name);
	editor.view.dispatch(editor.state.tr.setMeta(name, "hide"));
}

/**
 * The keys and the place of each `EditorMenu`. `Alt+F10` moves the focus into
 * the menu, because `Tab` has a use in a list and in a table. `Escape` hides
 * it until the selection changes.
 */
export const FloatingMenus = Extension.create<object, FloatingMenusStorage>({
	name: "floatingMenus",
	// Before the menus read `dismissed`.
	priority: 1000,

	addStorage: () => ({ open: new Map(), dismissed: new Set() }),

	addProseMirrorPlugins() {
		const { editor, storage } = this;
		return [
			new Plugin({
				props: {
					handleKeyDown: (_, event) => {
						const [name, toolbar] = [...storage.open].at(-1) ?? [];
						if (name === undefined) return false;
						if (event.key === "Escape") {
							// The page and the dialog around the editor also listen to it.
							event.stopPropagation();
							dismissMenu(editor, name);
							return true;
						}
						if (event.key !== "F10" || !event.altKey) return false;
						toolbar?.focus();
						return true;
					},
				},
				view: ({ dispatch }) => {
					// A menu gets its place before React renders its content.
					storage.resized = new ResizeObserver(() => {
						const { tr } = editor.state;
						for (const name of storage.open.keys())
							tr.setMeta(name, "updatePosition");
						dispatch(tr);
					});
					return {
						update: ({ state }, before) => {
							if (!state.selection.eq(before.selection))
								storage.dismissed.clear();
						},
						destroy: () => storage.resized?.disconnect(),
					};
				},
			}),
		];
	},
});
