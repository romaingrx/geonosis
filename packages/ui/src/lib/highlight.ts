import type { HighlighterCore } from "shiki/core";

/** For each reader of tokens. A longer line stays plain. */
export const TOKEN_OPTIONS = {
	theme: "geonosis",
	tokenizeMaxLineLength: 2000,
};

/** The editor reads a code again after each key, so a long one stays plain. */
const MAX_LENGTH = 20_000;
const RETRY_AFTER = 10_000;

/** The names that VS Code gives to a code that a person copies from it. */
const ALIASES = new Map([
	["typescriptreact", "tsx"],
	["javascriptreact", "jsx"],
]);

interface CodeLanguage {
	name: string;
	highlighter: HighlighterCore;
}

/** `current` holds the language once it loaded, or `null` if the code stays
 *  plain: the language is unknown, or its grammar did not load. */
interface LanguageLoad {
	promise: Promise<CodeLanguage | null>;
	current?: CodeLanguage | null;
}

const loads = new Map<string, LanguageLoad>();

async function load(name: string): Promise<CodeLanguage | null> {
	try {
		// The highlighter is large, so only a code with a language fetches it.
		const { loadLanguage } = await import("./shiki");
		const highlighter = await loadLanguage(name);
		return highlighter && { name, highlighter };
	} catch {
		setTimeout(() => loads.delete(name), RETRY_AFTER);
		return null;
	}
}

/**
 * Loads the language of a code, for example `ts`, `TypeScript` or the text
 * after the fence of a Markdown block. `null` means that the code stays plain.
 */
export function requestLanguage(
	code: string,
	language: string | null | undefined,
): LanguageLoad | null {
	const [typed = ""] = (language ?? "")
		.trim()
		.toLowerCase()
		.split(/[\s,{]/);
	if (typed === "" || code.length > MAX_LENGTH) return null;
	const name = ALIASES.get(typed) ?? typed;
	const known = loads.get(name);
	if (known) return known;
	const started: LanguageLoad = {
		promise: load(name).then((loaded) => {
			started.current = loaded;
			return loaded;
		}),
	};
	loads.set(name, started);
	return started;
}
