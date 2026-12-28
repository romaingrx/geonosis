import { waitFor } from "@testing-library/react";

// The tooltip popup has no ARIA role: it is a visual label only, so the
// tests find it by its slot.
const OPEN_TOOLTIP = '[data-slot="tooltip-content"]';

export function queryTooltip(): HTMLElement | null {
	return document.querySelector<HTMLElement>(OPEN_TOOLTIP);
}

export function findTooltip(): Promise<HTMLElement> {
	return waitFor(() => {
		const tooltip = queryTooltip();
		if (tooltip === null) throw new Error("No tooltip is open.");
		return tooltip;
	});
}
