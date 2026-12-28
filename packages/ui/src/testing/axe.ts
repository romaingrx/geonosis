import axe from "axe-core";
import type { Result, RuleObject } from "axe-core";
import { expect } from "vitest";

// jsdom loads no stylesheet and computes no colors, so these rules cannot
// give a correct result here. A Playwright page check covers them.
const JSDOM_DISABLED_RULES: RuleObject = {
	"color-contrast": { enabled: false },
	"link-in-text-block": { enabled: false },
};

// jsdom lays out nothing, so axe finds no dialog on the screen and does not
// know that a modal is open. In a browser, axe accepts focusable content under
// `aria-hidden` while a dialog is open, because the dialog keeps the focus.
const OPEN_DIALOG = "dialog[open], [role=dialog]";

// Base UI puts a tabbable, `aria-hidden` span at each edge of an open popup.
// The span moves the focus into or out of the popup at once, so the
// `aria-hidden-focus` report on it is false.
const BASE_UI_FOCUS_GUARD = "[data-base-ui-focus-guard]";

function formatViolation(violation: Result): string {
	const targets = violation.nodes
		.map((node) => `  - ${node.target.join(" ")}`)
		.join("\n");
	return `${violation.id} (${violation.impact ?? "unknown impact"}): ${violation.help}\n${targets}`;
}

/** Run axe on `container` and fail with each violation, its impact, and its targets. */
export async function expectNoAxeViolations(container: Element): Promise<void> {
	const context = { include: container, exclude: BASE_UI_FOCUS_GUARD };
	const dialogOpen =
		container.ownerDocument.querySelector(OPEN_DIALOG) !== null;
	const { violations } = await axe.run(context, {
		rules: dialogOpen
			? { ...JSDOM_DISABLED_RULES, "aria-hidden-focus": { enabled: false } }
			: JSDOM_DISABLED_RULES,
		resultTypes: ["violations"],
	});
	expect(
		violations.map((violation) => formatViolation(violation)),
		"axe violations",
	).toEqual([]);
}
