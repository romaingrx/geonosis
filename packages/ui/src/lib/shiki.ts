import {
	createCssVariablesTheme,
	createHighlighterCoreSync,
	type HighlighterCore,
} from "shiki/core";
import { createJavaScriptRegexEngine } from "shiki/engine/javascript";
import { type BundledLanguage, bundledLanguages } from "shiki/langs";

const TOKEN_OPTIONS = { theme: "geonosis", tokenizeMaxLineLength: 2000 };

/** What a reader of tokens needs. */
export interface CodeLanguage {
	name: string;
	highlighter: HighlighterCore;
	/** The theme, and the length from which a line stays plain. */
	options: typeof TOKEN_OPTIONS;
}

/** Each token takes a `--code-*` color of `theme.css`, so one result serves
 *  the light and the dark theme. */
const THEME = createCssVariablesTheme({
	name: TOKEN_OPTIONS.theme,
	variablePrefix: "--code-",
	fontStyle: false,
});

const highlighter = createHighlighterCoreSync({
	themes: [THEME],
	engine: createJavaScriptRegexEngine({ forgiving: true }),
});

function isLanguage(name: string): name is BundledLanguage {
	return Object.hasOwn(bundledLanguages, name);
}

/** Loads a language, or gives `null` if there is none with this name. */
export async function loadLanguage(name: string): Promise<CodeLanguage | null> {
	if (!isLanguage(name)) return null;
	await highlighter.loadLanguage(bundledLanguages[name]);
	return { name, highlighter, options: TOKEN_OPTIONS };
}
