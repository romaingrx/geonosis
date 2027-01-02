import {
	type AnnotationSide,
	registerCustomCSSVariableTheme,
} from "@pierre/diffs";
import type { CSSProperties } from "react";

/** Its tokens take the colors that `lib/shiki.ts` gives to every code. */
export const DIFF_THEME = "geonosis-diff";
registerCustomCSSVariableTheme(DIFF_THEME, {}, false);

const TOKENS = [
	"keyword",
	"string",
	"string-expression",
	"constant",
	"function",
	"parameter",
	"punctuation",
	"comment",
	"link",
	"inserted",
	"deleted",
	"changed",
];

const tint = (color: string) =>
	`color-mix(in lab, var(--card), var(${color}) 60%)`;

const VARIABLES: Record<`--diffs-${string}`, string> = {
	...Object.fromEntries(
		TOKENS.map((token) => [
			`--diffs-token-${token}`,
			`var(--code-token-${token})`,
		]),
	),
	"--diffs-foreground": "var(--code-foreground)",
	"--diffs-background": "var(--card)",
	"--diffs-light-bg": "var(--card)",
	"--diffs-dark-bg": "var(--card)",
	"--diffs-font-family": "var(--font-mono)",
	"--diffs-header-font-family": "var(--font-sans)",
	"--diffs-font-size": "var(--text-xs)",
	"--diffs-line-height": "20px",
	"--diffs-addition-color-override": "var(--code-token-inserted)",
	"--diffs-deletion-color-override": "var(--code-token-deleted)",
	// The number of the chosen line.
	"--diffs-modified-color-override": "var(--foreground)",
	"--diffs-bg-addition-override": tint("--code-token-inserted"),
	"--diffs-bg-deletion-override": tint("--code-token-deleted"),
	"--diffs-bg-separator-override": "var(--well)",
};

export const DIFF_STYLE: CSSProperties = VARIABLES;

/** A chosen line gets a ring and keeps its colors, which say what changed. With
 *  two columns the library marks both sides of a change, so the side counts. */
export const DIFF_CSS = `
	[data-selected-line] {
		--diffs-computed-selected-line-bg: var(--diffs-computed-diff-line-bg);
	}
	[data-line][data-selected-line] {
		box-shadow: inset 0 0 0 2px var(--chosen, var(--ring));
	}
	[data-line-type="change-addition"] {
		--chosen: var(--chosen-additions, transparent);
	}
	[data-line-type="change-deletion"] {
		--chosen: var(--chosen-deletions, transparent);
	}
`;

/** Marks a changed line on this side only. */
export const chosenSide = (side: AnnotationSide) => ({
	[`--chosen-${side}`]: "var(--ring)",
});
