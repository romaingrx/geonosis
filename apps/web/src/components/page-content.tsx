import { overlayStack } from "@geonosis/ui/overlay-layer";
import type { ReactNode } from "react";
import { CONTENT_ID } from "./content";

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
 *  not scroll. A field or a row that took the focus keeps it, and so does a
 *  window over the page. One that has no focus yet gives it back to the page. */
function takeFocus(content: HTMLElement | null): void {
	const isCovered =
		overlayStack.getState().layers.length > 0 &&
		document.activeElement !== document.body;
	if (content === null || isCovered) return;
	if (!content.contains(document.activeElement)) {
		content.focus({ preventScroll: true });
	}
}
