/**
 * The colors of a state. `accent` marks the decision that waits for a
 * person, and `danger` marks a refused or failed state.
 */
const TONE_CLASSES = {
	neutral: {
		icon: "text-muted-foreground",
		text: "text-foreground",
		dot: "bg-control",
	},
	accent: {
		icon: "text-primary",
		text: "text-primary",
		dot: "bg-primary",
	},
	danger: {
		icon: "text-destructive",
		text: "text-destructive",
		dot: "bg-destructive",
	},
} as const;

export type Tone = keyof typeof TONE_CLASSES;

export function toneIconClass(tone: Tone): string {
	return TONE_CLASSES[tone].icon;
}

export function toneTextClass(tone: Tone): string {
	return TONE_CLASSES[tone].text;
}

export function toneDotClass(tone: Tone): string {
	return TONE_CLASSES[tone].dot;
}
