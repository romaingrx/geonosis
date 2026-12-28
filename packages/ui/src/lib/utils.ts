import { type ClassValue, clsx } from "clsx";
import { extendTailwindMerge } from "tailwind-merge";

declare module "react" {
	interface CSSProperties {
		[variable: `--${string}`]: string | number | undefined;
	}
}

// tailwind-merge knows only the stock scales. Without these entries it reads
// `text-title` as a color and drops it beside `text-muted-foreground`.
const twMerge = extendTailwindMerge({
	extend: {
		theme: { spacing: ["row"] },
		classGroups: {
			"font-size": [{ text: ["title", "page", "figure"] }],
			shadow: [{ shadow: ["float"] }],
			opacity: [{ opacity: ["disabled"] }],
		},
	},
});

export function cn(...inputs: ClassValue[]) {
	return twMerge(clsx(inputs));
}
