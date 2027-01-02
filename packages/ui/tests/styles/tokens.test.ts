import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const STYLES = join(import.meta.dirname, "../../src/styles");

/** A stylesheet without its comments. */
function read(file: string): string {
	return readFileSync(join(STYLES, file), "utf8").replaceAll(
		/\/\*[\s\S]*?\*\//g,
		"",
	);
}

function declarations(css: string): Map<string, string> {
	return new Map(
		[...css.matchAll(/--([\w-]+):\s*([^;]+);/g)].map(
			([, name = "", value = ""]) => [name, value.trim()],
		),
	);
}

const BRAND = declarations(read("brand.css"));
const ROLES = declarations(read("theme.css"));

type Scheme = "light" | "dark";
type Rgb = readonly [number, number, number];

function color(scheme: Scheme, role: string): Rgb {
	const brand = /^var\(--(brand-[\w-]+)\)$/.exec(ROLES.get(role) ?? "")?.[1];
	if (brand === undefined) throw new Error(`--${role} is not a brand value`);
	const value = BRAND.get(brand) ?? "";
	const pair = /^light-dark\(#([\da-f]{6}), #([\da-f]{6})\)$/i.exec(value);
	const hex = pair?.[scheme === "light" ? 1 : 2];
	if (hex === undefined) {
		throw new Error(`--${brand} needs a light and a dark hex color`);
	}
	const channel = (at: number) => Number.parseInt(hex.slice(at, at + 2), 16);
	return [channel(0), channel(2), channel(4)];
}

function mix(top: Rgb, opacity: number, under: Rgb): Rgb {
	const channel = (at: 0 | 1 | 2) =>
		under[at] + (top[at] - under[at]) * opacity;
	return [channel(0), channel(1), channel(2)];
}

/** The contrast ratio of WCAG 2.2. */
function contrast(a: Rgb, b: Rgb): number {
	const luminance = (rgb: Rgb) => {
		const [red, green, blue] = rgb.map((channel) => {
			const part = channel / 255;
			return part <= 0.040_45 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4;
		}) as [number, number, number];
		return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
	};
	const [low = 0, high = 0] = [luminance(a), luminance(b)].toSorted(
		(first, second) => first - second,
	);
	return (high + 0.05) / (low + 0.05);
}

const TEXT = 4.5;
const SHAPE = 3;

const SOURCES = join(import.meta.dirname, "../../src");
const CODE = readdirSync(SOURCES, { recursive: true, encoding: "utf8" })
	.filter((file) => /\.tsx?$/.test(file))
	.map((file) => readFileSync(join(SOURCES, file), "utf8"))
	.join("\n");

/** The opacity of each focus ring in the components, by its color. */
const RINGS = new Map(
	[
		...CODE.matchAll(
			/\bring-(ring|sidebar-ring|destructive)(?:\/(\d+))?(?![\w-])/g,
		),
	].map(([name, role = "", percent = "100"]) => [
		name,
		{ role, opacity: Number(percent) / 100 },
	]),
);

/** Each fill that text can sit on, `accent` and `muted` under a hover. */
const FILLS = [
	"background",
	"card",
	"popover",
	"popover-hover",
	"well",
	"muted",
	"accent",
	"sidebar",
];

describe.each(["light", "dark"] as const)("the %s colors", (scheme) => {
	const of = (role: string) => color(scheme, role);
	const disabled = Number(BRAND.get("brand-disabled-opacity"));

	it.each(FILLS)("keep text readable on --%s", (fill) => {
		for (const text of ["foreground", "muted-foreground", "primary"]) {
			expect(contrast(of(text), of(fill)), text).toBeGreaterThanOrEqual(TEXT);
		}
		expect(
			contrast(mix(of("foreground"), disabled, of(fill)), of(fill)),
			"disabled text",
		).toBeGreaterThanOrEqual(TEXT);
	});

	it("keep text readable on words with an open thread", () => {
		for (const opacity of [0.2, 0.3])
			for (const under of ["background", "card", "popover", "accent"]) {
				const fill = mix(of("attention"), opacity, of(under));
				expect(contrast(of("foreground"), fill)).toBeGreaterThanOrEqual(TEXT);
			}
	});

	it("keep each level apart from the one below", () => {
		expect(contrast(of("background"), of("sidebar"))).toBeGreaterThan(1.02);
		expect(contrast(of("card"), of("background"))).toBeGreaterThan(1.02);
		// In the light theme, its shadow tells a window from a card.
		if (scheme === "dark")
			expect(contrast(of("popover"), of("card"))).toBeGreaterThan(1.05);
	});

	it("keep each token of a code readable", () => {
		const tokens = [...ROLES.keys()].filter((role) => role.startsWith("code-"));
		expect(tokens).not.toEqual([]);
		for (const token of tokens) {
			expect(contrast(of(token), of("well")), token).toBeGreaterThanOrEqual(
				TEXT,
			);
		}
	});

	it.each(FILLS)("keep shapes that carry a meaning visible on --%s", (fill) => {
		for (const shape of [
			"ring",
			"control",
			"primary",
			"primary-fill",
			"destructive",
			"positive",
			"attention",
		]) {
			expect(contrast(of(shape), of(fill)), shape).toBeGreaterThanOrEqual(
				SHAPE,
			);
		}
	});

	it.each([...RINGS])("keep the focus visible with %s", (_, ring) => {
		for (const under of ["background", "card", "popover", "sidebar"]) {
			expect(
				contrast(mix(of(ring.role), ring.opacity, of(under)), of(under)),
				under,
			).toBeGreaterThanOrEqual(SHAPE);
		}
	});

	// A red text changes to the text color under a hover.
	it.each(["background", "card", "popover"])(
		"keep an error readable on --%s",
		(fill) => {
			expect(contrast(of("destructive"), of(fill))).toBeGreaterThanOrEqual(
				TEXT,
			);
		},
	);

	it.each([
		["primary-fill", "primary-fill-foreground", 0.95],
		["destructive", "destructive-foreground", 0.95],
	] as const)(
		"keep the label of a --%s button readable, also under a hover",
		(fill, text, hover) => {
			const label = of(text);
			expect(contrast(label, of(fill))).toBeGreaterThanOrEqual(TEXT);
			for (const under of ["background", "card"]) {
				expect(
					contrast(label, mix(of(fill), hover, of(under))),
				).toBeGreaterThanOrEqual(TEXT);
			}
		},
	);

	it.each([
		["accent", "background"],
		["accent", "card"],
		["popover-hover", "popover"],
		["track", "well"],
		["track", "muted"],
	])("show a hover: --%s differs from --%s", (hover, fill) => {
		expect(contrast(of(hover), of(fill))).toBeGreaterThanOrEqual(1.05);
	});

	it.each(["border", "divider", "icon-muted"])("give --%s a color", (role) => {
		expect(contrast(of(role), of("card"))).toBeGreaterThanOrEqual(1.1);
	});

	it("keep the text of a selected sidebar row readable", () => {
		expect(
			contrast(of("sidebar-accent-foreground"), of("sidebar-accent")),
		).toBeGreaterThanOrEqual(TEXT);
	});
});

describe("the style files", () => {
	const others = readdirSync(STYLES).filter((file) => file !== "brand.css");

	it.each(others)("%s holds no raw color", (file) => {
		expect(
			read(file).match(/#[\da-f]{3,8}\b|\b(rgb|hsl|oklch|oklab)a?\(/gi),
		).toBeNull();
	});

	it.each(["brand.css", "theme.css"])(
		"%s declares each color again where a color scheme starts",
		(file) => {
			const colors = [...read(file).matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter(
				(rule) => /light-dark\(|--card:/.test(rule[2] ?? ""),
			);

			expect(
				colors.map(([, selector = ""]) => selector.trim().split(/,\s*/)),
			).toEqual([[":root", ".dark", ".scheme-light", ".scheme-dark"]]);
		},
	);

	it("names each brand value after its role, and uses each one", () => {
		const css = others.map((file) => read(file)).join("\n");
		const unused = [...BRAND.keys()].filter(
			(name) => name.startsWith("brand-") && !css.includes(`var(--${name})`),
		);
		expect(unused).toEqual([]);
	});
});
