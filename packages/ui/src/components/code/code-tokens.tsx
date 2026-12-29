import { Fragment, use } from "react";
import { requestLanguage } from "../../lib/highlight";

interface CodeTokensProps {
	code: string;
	language: string | null | undefined;
}

/** The text of a code, each token in its color. Suspends while the grammar
 *  of its language loads. */
export function CodeTokens({ code, language }: CodeTokensProps) {
	const load = requestLanguage(code, language);
	const loaded = load && use(load.promise);
	if (!loaded) return code;
	const { tokens } = loaded.highlighter.codeToTokens(code, {
		...loaded.options,
		lang: loaded.name,
	});
	return tokens.map((line, index) => (
		// oxlint-disable-next-line react/no-array-index-key -- a line has no other name than its number.
		<Fragment key={index}>
			{index > 0 ? "\n" : null}
			{line.map(({ content, offset, color }) => (
				<span key={offset} style={{ color }}>
					{content}
				</span>
			))}
		</Fragment>
	));
}
