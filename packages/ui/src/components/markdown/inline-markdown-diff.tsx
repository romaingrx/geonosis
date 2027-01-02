import type { JSONContent } from "@tiptap/core";
import type { Token } from "marked";
import { Fragment, type ReactNode } from "react";
import { ChangeScope, ScopedChange } from "./change-scope";
import { MARKDOWN_CODE_CLASS } from "./classes";
import { DELETED, diffWords, INSERTED, numberChanges } from "./diff-words";
import { inlineTokens } from "./inline-tokens";
import { plainTokenText } from "./marked";

type Marks = NonNullable<JSONContent["marks"]>;

const MARKS: ReadonlySet<string> = new Set(["strong", "em", "del"]);

function nodesOf(
	tokens: readonly Token[] = [],
	marks: Marks = [],
): JSONContent[] {
	return tokens.flatMap((token): JSONContent[] => {
		if (MARKS.has(token.type))
			return nodesOf("tokens" in token ? token.tokens : undefined, [
				...marks,
				{ type: token.type },
			]);
		if (token.type === "br") return [{ type: "hardBreak" }];
		const text = plainTokenText([token]);
		const own =
			token.type === "codespan" ? [...marks, { type: "code" }] : marks;
		return text === "" ? [] : [{ type: "text", text, marks: own }];
	});
}

function marked(words: ReactNode, { type, attrs }: Marks[number]): ReactNode {
	switch (type) {
		case "strong":
			return <strong>{words}</strong>;
		case "em":
			return <em>{words}</em>;
		case "del":
			return <s>{words}</s>;
		case "code":
			return <code className={MARKDOWN_CODE_CLASS}>{words}</code>;
		case INSERTED:
		case DELETED: {
			const number: unknown = attrs?.["change"];
			return (
				<ScopedChange kind={type} number={number}>
					{words}
				</ScopedChange>
			);
		}
		default:
			return words;
	}
}

interface InlineMarkdownDiffProps {
	before: string;
	after: string;
}

/** Shows a short text as `InlineMarkdown` does, with the words that were
 *  added and removed. */
export function InlineMarkdownDiff({ before, after }: InlineMarkdownDiffProps) {
	const nodes = numberChanges(
		diffWords(nodesOf(inlineTokens(before)), nodesOf(inlineTokens(after))),
	);
	return (
		<ChangeScope>
			{nodes.map(({ text, marks = [] }, index) => (
				// oxlint-disable-next-line react/no-array-index-key -- the words of one text never move.
				<Fragment key={index}>
					{text === undefined ? (
						<br />
					) : (
						marks.reduceRight<ReactNode>(
							(words, mark) => marked(words, mark),
							text,
						)
					)}
				</Fragment>
			))}
		</ChangeScope>
	);
}
