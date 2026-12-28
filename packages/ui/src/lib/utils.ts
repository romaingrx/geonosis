import { type ClassValue, clsx } from "clsx";
import { extendTailwindMerge } from "tailwind-merge";

declare module "react" {
	interface CSSProperties {
		[variable: `--${string}`]: string | number | undefined;
	}
}

// tailwind-merge knows only the stock font sizes. Without this entry it reads
// `text-title` as a color and drops it beside `text-muted-foreground`.
const twMerge = extendTailwindMerge({
	extend: { classGroups: { "font-size": [{ text: ["title"] }] } },
});

export function cn(...inputs: ClassValue[]) {
	return twMerge(clsx(inputs));
}
