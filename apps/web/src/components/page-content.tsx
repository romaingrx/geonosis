import { overlayStack } from "@geonosis/ui/overlay-layer";
import type { ReactNode } from "react";
import { CONTENT_ID } from "../frame/content";

/** The part of a page that scrolls. */
export function PageContent({ children }: { children: ReactNode }) {
	return (
		<div
			ref={takeFocus}
			id={CONTENT_ID}
			tabIndex={-1}
			className="min-h-0 flex-1 overflow-y-auto outline-none"
		>
			{children}
		</div>
	);
}

/** The keys that scroll need the focus in here, because the window itself does
 *  not scroll. A field or a row that took the focus keeps it. */
function takeFocus(content: HTMLElement | null): void {
	const isCovered = overlayStack.getState().layers.length > 0;
	if (content === null || isCovered) return;
	if (!content.contains(document.activeElement)) {
		content.focus({ preventScroll: true });
	}
}
