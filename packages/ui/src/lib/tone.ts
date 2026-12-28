/**
 * Canonical tone vocabulary across `@geonosis/ui`. Every consumer that needs a
 * tinted surface — status dots, kind tiles, KPI values, tag pills — reads
 * from this single table.
 *
 * Status tones carry meaning and map to the semantic status tokens. Tag
 * tones are the categorical Radix 8; they never read as a state. Every
 * class is spelled out so the Tailwind scanner keeps it.
 *
 * Five registers per tone: `surface` (chip), `tile` (icon housing), `icon`
 * (bare icon), `text` (numeric / emphasised value text), `dot` (solid status
 * dot).
 */
const TONE_CLASSES = {
	neutral: {
		surface: "bg-muted text-foreground",
		tile: "bg-muted text-foreground",
		icon: "text-muted-foreground",
		text: "text-foreground",
		dot: "bg-muted-foreground/40",
	},
	info: {
		surface: "bg-info-tint text-info",
		tile: "bg-info-tint text-info",
		icon: "text-info",
		text: "text-info",
		dot: "bg-info",
	},
	success: {
		surface: "bg-success-tint text-success",
		tile: "bg-success-tint text-success",
		icon: "text-success",
		text: "text-success",
		dot: "bg-success",
	},
	warning: {
		surface: "bg-warning-tint text-warning",
		tile: "bg-warning-tint text-warning",
		icon: "text-warning",
		text: "text-warning",
		dot: "bg-warning",
	},
	danger: {
		surface: "bg-destructive-tint text-destructive",
		tile: "bg-destructive-tint text-destructive",
		icon: "text-destructive",
		text: "text-destructive",
		dot: "bg-destructive",
	},
	orange: {
		surface: "bg-tag-orange-tint text-tag-orange",
		tile: "bg-tag-orange-tint text-tag-orange",
		icon: "text-tag-orange",
		text: "text-tag-orange",
		dot: "bg-tag-orange",
	},
	brown: {
		surface: "bg-tag-brown-tint text-tag-brown",
		tile: "bg-tag-brown-tint text-tag-brown",
		icon: "text-tag-brown",
		text: "text-tag-brown",
		dot: "bg-tag-brown",
	},
	teal: {
		surface: "bg-tag-teal-tint text-tag-teal",
		tile: "bg-tag-teal-tint text-tag-teal",
		icon: "text-tag-teal",
		text: "text-tag-teal",
		dot: "bg-tag-teal",
	},
	cyan: {
		surface: "bg-tag-cyan-tint text-tag-cyan",
		tile: "bg-tag-cyan-tint text-tag-cyan",
		icon: "text-tag-cyan",
		text: "text-tag-cyan",
		dot: "bg-tag-cyan",
	},
	indigo: {
		surface: "bg-tag-indigo-tint text-tag-indigo",
		tile: "bg-tag-indigo-tint text-tag-indigo",
		icon: "text-tag-indigo",
		text: "text-tag-indigo",
		dot: "bg-tag-indigo",
	},
	violet: {
		surface: "bg-tag-violet-tint text-tag-violet",
		tile: "bg-tag-violet-tint text-tag-violet",
		icon: "text-tag-violet",
		text: "text-tag-violet",
		dot: "bg-tag-violet",
	},
	plum: {
		surface: "bg-tag-plum-tint text-tag-plum",
		tile: "bg-tag-plum-tint text-tag-plum",
		icon: "text-tag-plum",
		text: "text-tag-plum",
		dot: "bg-tag-plum",
	},
	pink: {
		surface: "bg-tag-pink-tint text-tag-pink",
		tile: "bg-tag-pink-tint text-tag-pink",
		icon: "text-tag-pink",
		text: "text-tag-pink",
		dot: "bg-tag-pink",
	},
} as const;

export type Tone = keyof typeof TONE_CLASSES;

const STATUS_TONES = [
	"neutral",
	"info",
	"success",
	"warning",
	"danger",
] as const satisfies readonly Tone[];

/** The tones that carry a meaning, such as a risk or a result. */
export type StatusTone = (typeof STATUS_TONES)[number];

export const TAG_TONES = [
	"orange",
	"brown",
	"teal",
	"cyan",
	"indigo",
	"violet",
	"plum",
	"pink",
] as const satisfies readonly Tone[];

export type TagTone = (typeof TAG_TONES)[number];

/** Every tone, status tones first: the choices of a tone picker. */
export const TONES = [...STATUS_TONES, ...TAG_TONES] as const;

/** A stable tag tone for any seed (an entity id): same seed, same tone. */
export function tagToneFromSeed(seed: string): Tone {
	let hash = 0;
	for (let i = 0; i < seed.length; i++) {
		// oxlint-disable-next-line unicorn/prefer-math-trunc, unicorn/prefer-code-point -- `| 0` wraps the hash to 32 bits, and the hash reads UTF-16 code units, so each seed keeps its tone.
		hash = (hash * 31 + seed.charCodeAt(i)) | 0;
	}
	// oxlint-disable-next-line typescript/no-non-null-assertion -- index is bounded by modulo.
	return TAG_TONES[Math.abs(hash) % TAG_TONES.length]!;
}

export function toneSurfaceClass(tone: Tone): string {
	return TONE_CLASSES[tone].surface;
}

export function toneTileClass(tone: Tone): string {
	return TONE_CLASSES[tone].tile;
}

export function toneIconClass(tone: Tone): string {
	return TONE_CLASSES[tone].icon;
}

export function toneTextClass(tone: Tone): string {
	return TONE_CLASSES[tone].text;
}

export function toneDotClass(tone: Tone): string {
	return TONE_CLASSES[tone].dot;
}
