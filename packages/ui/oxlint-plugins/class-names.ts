// oxlint's native rules do not read inside Tailwind class strings. The
// plugins split a string into classes with these helpers. Node loads a
// plugin without a bundler, so an import of this file names its `.ts`
// extension.

export interface ClassName {
	/** The class as written: `dark:hover:!bg-sky-50`. */
	raw: string;
	/** The utility alone, without variants and `!`: `bg-sky-50`. */
	utility: string;
}

function parseClass(raw: string): ClassName {
	let depth = 0;
	let utilityStart = 0;
	for (let i = 0; i < raw.length; i++) {
		const char = raw[i];
		if (char === "[" || char === "(") depth++;
		else if (char === "]" || char === ")") depth--;
		else if (char === ":" && depth === 0) utilityStart = i + 1;
	}
	return { raw, utility: raw.slice(utilityStart).replaceAll(/^!|!$/g, "") };
}

export function classesOf(text: string): ClassName[] {
	return text
		.split(/\s+/)
		.filter(Boolean)
		.map((part) => parseClass(part));
}
