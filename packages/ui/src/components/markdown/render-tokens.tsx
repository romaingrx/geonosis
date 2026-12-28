import type { Token, Tokens } from "marked";
import { createElement, Fragment, type ReactNode } from "react";
import { isAllowedHref } from "../../lib/link-href";
import { BLANK_LINES, decodeEntities, plainTokenText } from "./marked";

// oxlint-disable-next-line composition/no-raw-typography -- Markdown prose renders semantic h1..h6 matching TipTap output.
const HEADING_TAGS = ["h1", "h2", "h3", "h4", "h5", "h6"] as const;

type BlockToken =
	| Tokens.Blockquote
	| Tokens.Code
	| Tokens.Heading
	| Tokens.Hr
	| Tokens.List
	| Tokens.Paragraph
	| Tokens.Space
	| Tokens.Text;

type InlineToken =
	| Tokens.Br
	| Tokens.Codespan
	| Tokens.Del
	| Tokens.Em
	| Tokens.Escape
	| Tokens.Link
	| Tokens.Strong
	| Tokens.Text;

const BLOCK_TOKEN_TYPES: ReadonlySet<string> = new Set<BlockToken["type"]>([
	"blockquote",
	"code",
	"heading",
	"hr",
	"list",
	"paragraph",
	"space",
	"text",
]);

const INLINE_TOKEN_TYPES: ReadonlySet<string> = new Set<InlineToken["type"]>([
	"br",
	"codespan",
	"del",
	"em",
	"escape",
	"link",
	"strong",
	"text",
]);

function isBlockToken(token: Token): token is BlockToken {
	return BLOCK_TOKEN_TYPES.has(token.type);
}

function isInlineToken(token: Token): token is InlineToken {
	return INLINE_TOKEN_TYPES.has(token.type);
}

/** Renders a sequence of top-level or nested Markdown block tokens to React nodes. */
export function renderBlocks(tokens: readonly Token[]): ReactNode {
	const blocks = withTrailingBlankLines(tokens);
	const first = blocks.findIndex((token) => token.type !== "space");
	const last = blocks.findLastIndex((token) => token.type !== "space");
	return blocks.map((token, index) => (
		// oxlint-disable-next-line react/no-array-index-key -- static token stream keyed by position
		<Fragment key={index}>
			{token.type === "space"
				? Array.from(
						{ length: emptyParagraphs(token, first < index && index < last) },
						(_, line) => (
							<p key={line}>
								<br />
							</p>
						),
					)
				: renderBlock(token)}
		</Fragment>
	));
}

const TRAILING_BLANK_LINES = /\n[^\S\n]*(?:\n[^\S\n]*)+$/;

/** Splits the blank lines that a block keeps at its end into a space, as
 *  the markdown parser of TipTap does. */
function withTrailingBlankLines(tokens: readonly Token[]): Token[] {
	return tokens.flatMap((token, index) => {
		if (token.type === "space" || tokens[index + 1]?.type === "space") {
			return [token];
		}
		const blank = TRAILING_BLANK_LINES.exec(token.raw)?.[0];
		if (blank === undefined) return [token];
		return [
			{ ...token, raw: token.raw.slice(0, -blank.length) },
			{ type: "space", raw: blank },
		];
	});
}

/** The empty paragraphs that TipTap parses from a space: each blank line
 *  beyond the one that separates two blocks. */
function emptyParagraphs(space: Token, betweenBlocks: boolean): number {
	const separators =
		space.raw.replaceAll("\r\n", "\n").split("\n\n").length - 1;
	return Math.max(separators - (betweenBlocks ? 1 : 0), 0);
}

function renderBlock(token: Token): ReactNode {
	if (!isBlockToken(token)) return <p>{token.raw}</p>;
	switch (token.type) {
		case "space":
			throw new Error("renderBlocks renders the spaces.");
		case "paragraph":
			return (
				<p>
					{BLANK_LINES.has(token.text) ? (
						<br />
					) : (
						renderInlines(token.tokens, true)
					)}
				</p>
			);
		case "heading":
			return renderHeading(token);
		case "blockquote":
			return <blockquote>{renderBlocks(token.tokens)}</blockquote>;
		case "code":
			return (
				<pre>
					<code>{token.text}</code>
				</pre>
			);
		case "hr":
			return <hr />;
		case "list":
			return renderList(token);
		case "text":
			return token.tokens
				? renderInlines(token.tokens, true)
				: decodeEntities(token.text);
	}
}

function renderHeading(token: Tokens.Heading): ReactNode {
	// SingleLineHeading replaces hard breaks in headings with a space.
	const content = renderInlines(token.tokens, false);
	const tag = HEADING_TAGS[token.depth - 1];
	if (!tag) throw new Error(`Unexpected heading depth ${token.depth}.`);
	return createElement(tag, undefined, content);
}

const EMPTY_TASK = /^\[([ x])\]\s*$/i;

/** The parser reads a task without a text as a plain item. */
function withEmptyTask(item: Tokens.ListItem): Tokens.ListItem {
	const mark = item.task ? undefined : EMPTY_TASK.exec(item.text)?.[1];
	if (mark === undefined) return item;
	return { ...item, task: true, checked: mark !== " ", tokens: [] };
}

/** A numbered list has no tasks, so its checkbox is the start of the text. */
function withCheckboxText(item: Tokens.ListItem): Tokens.ListItem {
	const [checkbox, first, ...rest] = item.tokens;
	if (checkbox?.type !== "checkbox" || !first || !("tokens" in first))
		return item;
	const tokens = [checkbox, ...(first.tokens ?? [])];
	return { ...item, tokens: [{ ...first, tokens }, ...rest] };
}

/** Splits a list where a task follows a plain item, as TipTap does. */
function splitTasks(items: readonly Tokens.ListItem[]): Tokens.ListItem[][] {
	const lists: Tokens.ListItem[][] = [];
	for (const item of items) {
		const list = lists.at(-1);
		if (list?.[0]?.task === item.task) list.push(item);
		else lists.push([item]);
	}
	return lists;
}

function renderList(token: Tokens.List): ReactNode {
	if (token.ordered)
		return renderItems({
			...token,
			items: token.items.map((item) => withCheckboxText(item)),
		});
	return splitTasks(token.items.map((item) => withEmptyTask(item))).map(
		(items, index) => (
			// oxlint-disable-next-line react/no-array-index-key -- static token stream keyed by position
			<Fragment key={index}>{renderItems({ ...token, items })}</Fragment>
		),
	);
}

function renderItems(token: Tokens.List): ReactNode {
	if (!token.ordered && token.items[0]?.task) {
		return (
			<ul data-type="taskList">
				{token.items.map((item, index) => (
					<li
						// oxlint-disable-next-line react/no-array-index-key -- static token stream keyed by position
						key={index}
						data-type="taskItem"
						data-checked={String(Boolean(item.checked))}
					>
						<span>
							<input
								type="checkbox"
								checked={Boolean(item.checked)}
								aria-label={plainTokenText(item.tokens)}
								disabled
								readOnly
							/>
						</span>
						<div>{renderTaskItemContent(item)}</div>
					</li>
				))}
			</ul>
		);
	}

	const items = token.items.map((item, index) => (
		// oxlint-disable-next-line react/no-array-index-key -- static token stream keyed by position
		<li key={index}>{renderBlocks(item.tokens)}</li>
	));
	if (token.ordered) {
		const start =
			typeof token.start === "number" && token.start !== 1
				? token.start
				: undefined;
		return <ol start={start}>{items}</ol>;
	}
	return <ul>{items}</ul>;
}

/** The parser puts the checkbox in the item, or in its first paragraph. */
function withoutCheckbox(tokens: readonly Token[]): Token[] {
	return tokens.filter((child) => child.type !== "checkbox");
}

function dropCheckbox(block: Token): Token {
	if (block.type !== "paragraph" || !("tokens" in block) || !block.tokens)
		return block;
	return { ...block, tokens: withoutCheckbox(block.tokens) };
}

function renderTaskItemContent(item: Tokens.ListItem): ReactNode {
	const contentTokens = withoutCheckbox(item.tokens).map((child) =>
		dropCheckbox(child),
	);
	const [first, ...rest] = contentTokens;
	if (first?.type === "text") {
		return (
			<>
				<p>{renderBlock(first)}</p>
				{rest.length > 0 ? renderBlocks(rest) : null}
			</>
		);
	}
	return renderBlocks(contentTokens);
}

function renderInlines(
	tokens: readonly Token[],
	allowBreak: boolean,
): ReactNode {
	return tokens.map((token, index) => (
		// oxlint-disable-next-line react/no-array-index-key -- static token stream keyed by position
		<Fragment key={index}>{renderInline(token, allowBreak)}</Fragment>
	));
}

function renderInline(token: Token, allowBreak: boolean): ReactNode {
	if (!isInlineToken(token)) return token.raw;
	switch (token.type) {
		case "text":
			return token.tokens
				? renderInlines(token.tokens, allowBreak)
				: decodeEntities(token.text);
		case "escape":
			return token.text;
		case "br":
			return allowBreak ? <br /> : " ";
		case "strong":
			return <strong>{renderInlines(token.tokens, allowBreak)}</strong>;
		case "em":
			return <em>{renderInlines(token.tokens, allowBreak)}</em>;
		case "del":
			return <s>{renderInlines(token.tokens, allowBreak)}</s>;
		case "codespan":
			return <code>{token.text}</code>;
		case "link":
			return renderLink(token, allowBreak);
	}
}

function renderLink(token: Tokens.Link, allowBreak: boolean): ReactNode {
	if (!isAllowedHref(token.href)) {
		return token.raw;
	}
	return (
		<a
			href={token.href}
			title={token.title ?? undefined}
			target="_blank"
			rel="noopener noreferrer nofollow"
		>
			{renderInlines(token.tokens, allowBreak)}
		</a>
	);
}
