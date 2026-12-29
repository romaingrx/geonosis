import {
	createCssVariablesTheme,
	createHighlighterCore,
	type HighlighterCore,
} from "shiki/core";
import { createJavaScriptRegexEngine } from "shiki/engine/javascript";
import { type BundledLanguage, bundledLanguages } from "shiki/langs";

/** Each token takes a `--code-*` color of `theme.css`, so one result serves
 *  the light and the dark theme. */
const THEME = createCssVariablesTheme({
	name: "geonosis",
	variablePrefix: "--code-",
	fontStyle: false,
});

/** For each reader of tokens. A longer line stays plain. */
export const TOKEN_OPTIONS = {
	theme: THEME.name ?? "geonosis",
	tokenizeMaxLineLength: 2000,
};

/** The editor reads a block again after each key, so a long one stays plain. */
const MAX_LENGTH = 50_000;

export interface CodeLanguage {
	id: BundledLanguage;
	highlighter: HighlighterCore;
}

/** A language that loads. `current` holds it once it did, or `null` if its
 *  grammar failed to load. */
interface LanguageLoad {
	promise: Promise<CodeLanguage | null>;
	current?: CodeLanguage | null;
}

let shared: Promise<HighlighterCore> | undefined;

function createHighlighter(): Promise<HighlighterCore> {
	return createHighlighterCore({
		themes: [THEME],
		engine: createJavaScriptRegexEngine({ forgiving: true }),
	});
}

async function loadLanguage(id: BundledLanguage): Promise<CodeLanguage> {
	shared ??= createHighlighter();
	const highlighter = await shared;
	await highlighter.loadLanguage(bundledLanguages[id]);
	return { id, highlighter };
}

const loads = new Map<BundledLanguage, LanguageLoad>();

function isLanguage(name: string): name is BundledLanguage {
	return Object.hasOwn(bundledLanguages, name);
}

/**
 * The language of a code, for example `ts`, `TypeScript` or the text after the
 * fence of a Markdown block. `null` means that the code stays plain.
 */
export function languageLoad(
	code: string,
	language: string | null | undefined,
): LanguageLoad | null {
	const [name = ""] = (language ?? "")
		.trim()
		.toLowerCase()
		.split(/[\s,{]/);
	if (!isLanguage(name) || code.length > MAX_LENGTH) return null;
	const known = loads.get(name);
	if (known) return known;
	const load: LanguageLoad = {
		promise: loadLanguage(name)
			.catch(() => null)
			.then((loaded) => {
				load.current = loaded;
				return loaded;
			}),
	};
	loads.set(name, load);
	return load;
}
