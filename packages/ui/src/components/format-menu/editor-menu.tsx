import { Plugin, PluginKey } from "@tiptap/pm/state";
import type { Editor } from "@tiptap/react";
import { BubbleMenu, type BubbleMenuProps } from "@tiptap/react/menus";
import { type ReactNode, useEffect, useEffectEvent, useRef } from "react";

const VIEWPORT_MARGIN = 8;

interface EditorMenuProps {
	editor: Editor;
	/** The name of the menu in the plugins of the editor. */
	name: string;
	/** The name for a screen reader. */
	label: string;
	/** Whether the selection has a use for the menu. */
	isFor: (editor: Editor) => boolean;
	placement?: NonNullable<BubbleMenuProps["options"]>["placement"];
	/** What the menu is next to, if it is not the selection. */
	anchor?: () => HTMLElement | null;
	onHide?: () => void;
	children: ReactNode;
}

/**
 * A toolbar that floats over an editor. `Alt+F10` moves the focus into it,
 * because `Tab` has a use in a list and in a table. `Escape` hides it until
 * the selection changes.
 */
export function EditorMenu({
	editor,
	name,
	label,
	isFor,
	placement = "top",
	anchor,
	onHide,
	children,
}: EditorMenuProps) {
	const toolbar = useRef<HTMLDivElement>(null);
	const visible = useRef(false);
	const dismissed = useRef(false);

	const dismiss = () => {
		dismissed.current = true;
		editor.view.dispatch(editor.state.tr.setMeta(name, "hide"));
	};

	const onEditorKeyDown = useEffectEvent((event: KeyboardEvent): boolean => {
		if (!visible.current) return false;
		if (event.key === "Escape") {
			// The page and the dialog around the editor also listen to it.
			event.stopPropagation();
			dismiss();
			return true;
		}
		if (event.key !== "F10" || !event.altKey) return false;
		toolbar.current?.focus();
		return true;
	});

	// oxlint-disable-next-line effects/no-direct-effect -- TipTap runs its plugins outside React.
	useEffect(() => {
		const key = new PluginKey(name);
		editor.registerPlugin(
			new Plugin({
				key,
				props: { handleKeyDown: (_, event) => onEditorKeyDown(event) },
				view: ({ dispatch }) => {
					// The menu gets its place before React renders its content.
					const resized = new ResizeObserver(() => {
						dispatch(editor.state.tr.setMeta(name, "updatePosition"));
					});
					if (toolbar.current) resized.observe(toolbar.current);
					return {
						update: ({ state }, before) => {
							if (!state.selection.eq(before.selection))
								dismissed.current = false;
						},
						destroy: () => resized.disconnect(),
					};
				},
			}),
			(own, others) => [own, ...others],
		);
		return () => {
			editor.unregisterPlugin(key);
		};
	}, [editor, name]);

	return (
		<BubbleMenu
			editor={editor}
			pluginKey={name}
			ref={toolbar}
			role="toolbar"
			aria-label={label}
			// Before the tooltip of a button, which also closes on `Escape`.
			onKeyDownCapture={(event) => {
				const { key, isComposing } = event.nativeEvent;
				if (key !== "Escape" || isComposing) return;
				event.stopPropagation();
				// First, or a dialog takes the focus of the menu that goes away.
				editor.view.focus();
				dismiss();
			}}
			className="z-50 flex max-w-[calc(100vw-(--spacing(4)))] items-center gap-0.5 overflow-x-strip rounded-lg border bg-popover p-0.5 text-popover-foreground shadow-float outline-none *:shrink-0 focus-visible:border-ring"
			options={{
				placement,
				shift: { padding: VIEWPORT_MARGIN },
				onShow: () => {
					visible.current = true;
				},
				onHide: () => {
					visible.current = false;
					onHide?.();
				},
			}}
			getReferencedVirtualElement={anchor}
			shouldShow={({ element }) =>
				editor.isEditable &&
				(editor.isFocused || element.contains(document.activeElement)) &&
				!dismissed.current &&
				isFor(editor)
			}
		>
			{children}
		</BubbleMenu>
	);
}
