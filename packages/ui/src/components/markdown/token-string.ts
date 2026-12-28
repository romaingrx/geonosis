import type { MarkdownToken } from "@tiptap/core";

/** A string field of a Markdown token. The token type gives each field as `any`. */
export function tokenString(
	token: MarkdownToken,
	key: "href" | "title",
): string | undefined {
	const value: unknown = token[key];
	return typeof value === "string" ? value : undefined;
}
