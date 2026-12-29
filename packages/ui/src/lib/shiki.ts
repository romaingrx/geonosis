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

const highlighter = createHighlighterCore({
	themes: [THEME],
	engine: createJavaScriptRegexEngine({ forgiving: true }),
});

function isLanguage(name: string): name is BundledLanguage {
	return Object.hasOwn(bundledLanguages, name);
}

/** The highlighter once it knows a language, or `null` if there is none. */
export async function loadLanguage(
	name: string,
): Promise<HighlighterCore | null> {
	if (!isLanguage(name)) return null;
	const loaded = await highlighter;
	await loaded.loadLanguage(bundledLanguages[name]);
	return loaded;
}
