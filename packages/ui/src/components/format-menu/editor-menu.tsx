import type { Editor } from "@tiptap/react";
import { BubbleMenu, type BubbleMenuProps } from "@tiptap/react/menus";
import { type ReactNode, useRef } from "react";
import { dismissMenu, hideMenu, isDismissed, showMenu } from "./floating-menus";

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

/** A toolbar that floats over an editor with the `FloatingMenus` extension. */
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
				dismissMenu(editor, name);
			}}
			className="z-50 flex max-w-[calc(100vw-(--spacing(4)))] items-center gap-0.5 overflow-x-strip rounded-lg border bg-popover p-0.5 text-popover-foreground shadow-float outline-none *:shrink-0 focus-visible:border-ring"
			options={{
				placement,
				shift: { padding: VIEWPORT_MARGIN },
				onShow: () => {
					if (toolbar.current) showMenu(editor, name, toolbar.current);
				},
				onHide: () => {
					hideMenu(editor, name);
					onHide?.();
				},
			}}
			getReferencedVirtualElement={anchor}
			shouldShow={({ element }) =>
				// The timer of a menu can outlive its editor.
				!editor.isDestroyed &&
				(editor.isFocused || element.contains(document.activeElement)) &&
				!isDismissed(editor, name) &&
				isFor(editor)
			}
		>
			{children}
		</BubbleMenu>
	);
}
