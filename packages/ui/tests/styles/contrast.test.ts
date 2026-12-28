import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * WCAG contrast gate over the semantic maps in theme.css. Reads the
 * `:root` and `.dark` blocks of brand.css and theme.css, resolves `var()` chains down to hex, and
 * asserts each foreground/ground pair. A
 * translucent ground is checked over every fill a chip sits on.
 */

const CSS = ["brand.css", "theme.css"]
	.map((file) =>
		readFileSync(join(__dirname, "../../src/styles", file), "utf8"),
	)
	.join("\n")
	.replaceAll(/\/\*[\s\S]*?\*\//g, "");

type Theme = "light" | "dark";

/** WCAG 1.4.3 body text. */
const TEXT = 4.5;
/** WCAG 1.4.11 non-text UI and large/tertiary text. */
const UI = 3;

const PAIRS: readonly (readonly [fg: string, bg: string, min: number])[] = [
	["foreground", "background", TEXT],
	["foreground", "card", TEXT],
	["popover-foreground", "popover", TEXT],
	["muted-foreground", "background", TEXT],
	["muted-foreground", "card", TEXT],
	["muted-foreground", "muted", TEXT],
	["muted-foreground", "popover", TEXT],
	["muted-foreground", "destructive-tint", TEXT],
	["muted-foreground", "success-tint", TEXT],
	["muted-foreground", "warning-tint", TEXT],
	["muted-foreground", "info-tint", TEXT],
	["sidebar-foreground", "sidebar", TEXT],
	["primary-foreground", "primary", TEXT],
	["secondary-foreground", "secondary", TEXT],
	["accent-foreground", "accent", TEXT],
	["link", "background", TEXT],
	["destructive", "background", TEXT],
	["destructive", "destructive-tint", TEXT],
	["destructive-action-foreground", "destructive-action", TEXT],
	["success", "background", TEXT],
	["success", "success-tint", TEXT],
	["warning", "background", TEXT],
	["warning", "warning-tint", TEXT],
	["info", "background", TEXT],
	["info", "info-tint", TEXT],
	["status-pending", "status-pending-tint", TEXT],
	["status-active", "status-active-tint", TEXT],
	["status-done", "status-done-tint", TEXT],
	["status-cancelled", "status-cancelled-tint", TEXT],
	["tag-orange", "tag-orange-tint", TEXT],
	["tag-orange", "background", TEXT],
	["tag-brown", "tag-brown-tint", TEXT],
	["tag-brown", "background", TEXT],
	["tag-teal", "tag-teal-tint", TEXT],
	["tag-teal", "background", TEXT],
	["tag-cyan", "tag-cyan-tint", TEXT],
	["tag-cyan", "background", TEXT],
	["tag-indigo", "tag-indigo-tint", TEXT],
	["tag-indigo", "background", TEXT],
	["tag-violet", "tag-violet-tint", TEXT],
	["tag-violet", "background", TEXT],
	["tag-plum", "tag-plum-tint", TEXT],
	["tag-plum", "background", TEXT],
	["tag-pink", "tag-pink-tint", TEXT],
	["tag-pink", "background", TEXT],
	["faint", "background", UI],
	["faint", "sidebar", UI],
	["ring", "background", UI],
];

/** The page, card, popover, hover, and highlight fills. */
const CHIP_GROUNDS = ["background", "card", "popover", "muted", "accent"];

/** The least luminance step that keeps a neutral chip apart from its fill. */
const SEPARATION = 1.05;

const WASH =
	/^color-mix\(\s*in oklab,\s*var\(--([\w-]+)\)\s+(\d+)%,\s*transparent\s*\)$/;

function group(match: RegExpMatchArray, index: number): string {
	const value = match[index];
	if (value === undefined) throw new Error(`no group ${index} in ${match[0]}`);
	return value;
}

function declarations(selector: string): Map<string, string> {
	const out = new Map<string, string>();
	const blocks = CSS.matchAll(
		new RegExp(`${selector.replace(".", "\\.")}\\s*\\{([^}]*)\\}`, "g"),
	);
	for (const block of blocks) {
		for (const decl of group(block, 1).matchAll(/--([\w-]+):\s*([^;]+);/g)) {
			out.set(group(decl, 1), group(decl, 2).trim());
		}
	}
	return out;
}

function tokens(theme: Theme): Map<string, string> {
	const map = declarations(":root");
	if (theme === "dark") {
		for (const [name, value] of declarations(".dark")) map.set(name, value);
	}
	return map;
}

function resolve(map: Map<string, string>, name: string): string {
	const value = map.get(name);
	if (value === undefined) throw new Error(`token --${name} is not defined`);
	const ref = /^var\(--([\w-]+)\)$/.exec(value);
	return ref ? resolve(map, group(ref, 1)) : value;
}

/** The opaque color that a ground token shows over `fill`. */
function shown(map: Map<string, string>, name: string, fill: string): string {
	const value = resolve(map, name);
	const wash = WASH.exec(value);
	if (!wash) return value;
	const alpha = Number(group(wash, 2)) / 100;
	return over(resolve(map, group(wash, 1)), alpha, resolve(map, fill));
}

const hexChannel = (hex: string, i: number) =>
	Number.parseInt(hex.slice(i, i + 2), 16);

function over(fg: string, alpha: number, bg: string): string {
	const mixed = [1, 3, 5].map((i) => {
		const base = hexChannel(bg, i);
		return Math.round(base + (hexChannel(fg, i) - base) * alpha)
			.toString(16)
			.padStart(2, "0");
	});
	return `#${mixed.join("")}`;
}

function luminance(hex: string): number {
	const match = /^#([0-9a-f]{6})$/i.exec(hex);
	if (!match) throw new Error(`expected a 6-digit hex color, got ${hex}`);
	const digits = group(match, 1);
	const linear = (i: number) => {
		const channel = Number.parseInt(digits.slice(i, i + 2), 16) / 255;
		return channel <= 0.03928
			? channel / 12.92
			: ((channel + 0.055) / 1.055) ** 2.4;
	};
	return 0.2126 * linear(0) + 0.7152 * linear(2) + 0.0722 * linear(4);
}

function contrast(a: string, b: string): number {
	const [la, lb] = [luminance(a), luminance(b)];
	return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

describe.each<Theme>(["light", "dark"])("%s theme contrast", (theme) => {
	const map = tokens(theme);

	it.each(PAIRS)("--%s on --%s reaches %s:1", (fg, bg, min) => {
		const text = resolve(map, fg);
		for (const fill of CHIP_GROUNDS) {
			expect(contrast(text, shown(map, bg, fill))).toBeGreaterThanOrEqual(min);
		}
	});

	it.each(CHIP_GROUNDS)("keeps the pending ground apart from --%s", (fill) => {
		const ground = shown(map, "status-pending-tint", fill);
		expect(contrast(ground, resolve(map, fill))).toBeGreaterThanOrEqual(
			SEPARATION,
		);
	});

	it("gives every light semantic token a dark value", () => {
		const light = declarations(":root");
		const dark = declarations(".dark");
		const semantic = [...light.keys()].filter(
			(name) => !name.startsWith("brand-") && !name.startsWith("duration-"),
		);
		const missing = semantic.filter(
			(name) => name !== "radius" && !dark.has(name),
		);
		expect(missing).toEqual([]);
	});
});
