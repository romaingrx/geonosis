/** The box of a code, also in the editor. Its look is in `styles/code.css`. */
export const CODE_BLOCK_CLASS = "code-block";

/** Names the language for a paste into an editor. The rest of a fence is text
 *  of a person, which must not become a class of the app. */
export function languageClass(
	language: string | null | undefined,
): string | undefined {
	const [name] = (language ?? "").trim().split(/\s/);
	return name ? `language-${name}` : undefined;
}
