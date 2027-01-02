import {
	Marked,
	type Token,
	Tokenizer,
	type TokenizerAndRendererExtension,
	type Tokens,
} from "marked";

const TAG_TYPES: ReadonlyMap<string, string> = new Map([
	["strong", "strong"],
	["em", "em"],
	["s", "del"],
]);

/** Code and escaped characters, where a closing tag is text. */
const LITERAL = /(?<!`)(`+)(?!`).*?(?<!`)\1(?!`)|\\./gs;

/** The tags that `withMarkTags` writes. */
const MARK_TAG: TokenizerAndRendererExtension = {
	name: "markTag",
	level: "inline",
	start: (src) => /<(?:strong|em|s)>/.exec(src)?.index,
	tokenizer(src) {
		const [open, tag = ""] = /^<(strong|em|s)>/.exec(src) ?? [];
		const type = TAG_TYPES.get(tag);
		const close = `</${tag}>`;
		if (open === undefined || type === undefined || !src.includes(close))
			return undefined;
		const end = src
			.replaceAll(LITERAL, (literal) => " ".repeat(literal.length))
			.indexOf(close);
		if (end <= open.length) return undefined;
		const raw = src.slice(0, end + close.length);
		const text = src.slice(open.length, end);
		return {
			type,
			raw,
			text,
			tokens: this.lexer.inlineTokens(text),
		};
	},
};

/** A cell of a table has no other way to write a line break. */
const BREAK_TAG: TokenizerAndRendererExtension = {
	name: "breakTag",
	level: "inline",
	start: (src) => /<br *\/?>/i.exec(src)?.index,
	tokenizer(src) {
		const raw = /^<br *\/?>/i.exec(src)?.[0];
		return raw === undefined ? undefined : { type: "br", raw };
	},
};

function cellsIn(row: string): number {
	const bars = row
		.trim()
		.replaceAll(/\\./g, "")
		.replaceAll(/^\||\|$/g, "");
	return bars.split("|").length;
}

function widened(row: string, cell: string, count: number): string {
	const open = row.trimEnd().replace(/(?<!\\)\|$/, "");
	return `${open}${`|${cell}`.repeat(count)}|`;
}

const NUMERIC_ENTITY = /&#(?:\d+|x[\da-f]+);/gi;
const STARTS_WITH_ENTITY = new RegExp(`^${NUMERIC_ENTITY.source}`, "i");

const INVISIBLE =
	/^(?![\t\n])[\p{Cc}\p{Default_Ignorable_Code_Point}\u2028\u2029\uFFF9-\uFFFB]$/u;

/** An entity of an invisible character stays text, because an agent reads it
 *  and a person would not see it. */
function keepInvisibleEntities(text: string): string {
	return text.replaceAll(NUMERIC_ENTITY, (entity) =>
		INVISIBLE.test(decodeEntities(entity))
			? entity.replace("&", "&amp;")
			: entity,
	);
}

const INVISIBLE_ENTITY: TokenizerAndRendererExtension = {
	name: "invisibleEntity",
	level: "inline",
	start: (src) => src.search(NUMERIC_ENTITY),
	tokenizer(src) {
		const raw = STARTS_WITH_ENTITY.exec(src)?.[0] ?? "";
		const text = keepInvisibleEntities(raw);
		return text === raw ? undefined : { type: "text", raw, text };
	},
};

/** marked writes the words of an address itself, past the extensions. */
function withAddressWords(
	token: Tokens.Link | undefined,
): Tokens.Link | undefined {
	if (!token) return undefined;
	const text = keepInvisibleEntities(token.text);
	return { ...token, tokens: [{ type: "text", raw: token.text, text }] };
}

/**
 * Raw HTML and link definitions stay literal text. An image
 * gives no image, so a text loads nothing: its `!` stays text before the link.
 * `undefined` skips a tokenizer; `false` would fall back to the default one.
 */
export function createMarked(): Marked {
	return new Marked({
		gfm: true,
		breaks: true,
		extensions: [MARK_TAG, BREAK_TAG, INVISIBLE_ENTITY],
		tokenizer: {
			html: () => undefined,
			tag: () => undefined,
			def: () => undefined,
			// A row drops the cells that its header has no column for.
			table(src) {
				const read = (source: string) =>
					Tokenizer.prototype.table.call(this, source);
				const token = read(src);
				if (!token) return undefined;
				const [header = "", columns = "", ...rows] = token.raw.split("\n");
				const missing =
					Math.max(0, ...rows.map((row) => cellsIn(row))) - token.header.length;
				if (missing <= 0) return token;
				const wide = [
					widened(header, " ", missing),
					widened(columns, "---", missing),
					...rows,
				];
				const wideToken = read(wide.join("\n"));
				return wideToken && { ...wideToken, raw: token.raw };
			},
			// No page opens an FTP address, so it stays text.
			url(src) {
				return /^ftp:/i.test(src)
					? undefined
					: withAddressWords(Tokenizer.prototype.url.call(this, src));
			},
			autolink(src) {
				return withAddressWords(Tokenizer.prototype.autolink.call(this, src));
			},
			link(src) {
				// An image in the words of a link would be a link in a link.
				if (this.lexer.state.inLink) return undefined;
				const token = Tokenizer.prototype.link.call(this, src);
				if (token?.type !== "link") return undefined;
				// Without words, nobody would see the link.
				return plainTokenText(token.tokens).trim() === "" ? undefined : token;
			},
		},
	});
}

/** A numbered list has no tasks, so its checkbox is the start of the text. */
export function checkboxAsText(item: Tokens.ListItem): Tokens.ListItem {
	const [checkbox, first, ...rest] = item.tokens;
	if (checkbox?.type === "checkbox" && first && "tokens" in first) {
		const tokens = [checkbox, ...(first.tokens ?? [])];
		return checkboxAsText({ ...item, tokens: [{ ...first, tokens }, ...rest] });
	}
	return { ...item, tokens: item.tokens.map((block) => withText(block)) };
}

const EMPTY_TASK = /^\[([ x])\]\s*$/i;

/** The parser reads a task without a text on its first line as a plain item. */
function withEmptyTask(item: Tokens.ListItem): Tokens.ListItem {
	const [first, ...rest] = item.tokens;
	if (item.task || (first?.type !== "text" && first?.type !== "paragraph")) {
		return item;
	}
	const mark = EMPTY_TASK.exec(String(first.text))?.[1];
	if (mark === undefined) return item;
	const line: Token = { type: "paragraph", raw: "", text: "", tokens: [] };
	return {
		...item,
		task: true,
		checked: mark !== " ",
		tokens: [line, ...rest],
	};
}

/** Splits a bullet list into runs of tasks and runs of plain items. */
export function splitTasks(
	items: readonly Tokens.ListItem[],
): { isTaskList: boolean; items: Tokens.ListItem[] }[] {
	const lists: { isTaskList: boolean; items: Tokens.ListItem[] }[] = [];
	for (const item of items.map((each) => withEmptyTask(each))) {
		const list = lists.at(-1);
		if (list?.isTaskList === item.task) list.items.push(item);
		else lists.push({ isTaskList: item.task, items: [item] });
	}
	return lists;
}

/** The parser puts the checkbox in the item, or in its first paragraph. */
export function withoutCheckbox(item: Tokens.ListItem): Tokens.ListItem {
	return {
		...item,
		tokens: item.tokens
			.filter((token) => token.type !== "checkbox")
			.map((block) => dropCheckbox(block)),
	};
}

function dropCheckbox(block: Token): Token {
	if (!("tokens" in block) || !("text" in block)) return block;
	const [checkbox, ...inlines] = block.tokens ?? [];
	if (checkbox?.type !== "checkbox") return block;
	const text = String(block.text);
	return {
		...block,
		text: text.startsWith(checkbox.raw)
			? text.slice(checkbox.raw.length)
			: text,
		tokens: inlines,
	};
}

function withText(block: Token): Token {
	if (!("tokens" in block) || block.tokens?.[0]?.type !== "checkbox")
		return block;
	const [{ raw }, ...inlines] = block.tokens;
	return { ...block, tokens: [{ type: "text", raw, text: raw }, ...inlines] };
}

/** The editor writes a blank line as a paragraph with one of these texts
 *  (the `Paragraph` extension of TipTap). */
export const BLANK_LINES: ReadonlySet<string> = new Set(["&nbsp;", "\u00A0"]);

/** The first line of a tight list item is a text, not a paragraph. */
export function isBlankLine(block: { type?: string; text?: string }): boolean {
	return (
		(block.type === "paragraph" || block.type === "text") &&
		BLANK_LINES.has(block.text ?? "")
	);
}

interface TextTokenLike {
	readonly type?: string;
	readonly text?: string;
	readonly tokens?: readonly TextTokenLike[];
}

/** Flattens inline Markdown tokens into plain text. */
export function plainTokenText(tokens: readonly TextTokenLike[]): string {
	return tokens
		.map((token) => {
			if (token.tokens) return plainTokenText(token.tokens);
			if (token.type === "br") return " ";
			const text = token.text ?? "";
			return token.type === "codespan" || token.type === "code"
				? text
				: decodeEntities(text);
		})
		.join("");
}

/**
 * Decodes the entities that the editor writes for a character of a text,
 * as `decodeHtmlEntities` of TipTap does. The code of the first paint must
 * not import `@tiptap/core`, which brings ProseMirror.
 */
export function decodeEntities(text: string): string {
	return text.replaceAll(
		/&(?:#(\d{1,7})|#[xX]([0-9a-fA-F]{1,6})|(lt|gt|quot|amp));/g,
		(entity, decimal?: string, hex?: string, name?: string) => {
			if (decimal !== undefined) return fromCodePoint(Number(decimal));
			if (hex !== undefined) return fromCodePoint(Number.parseInt(hex, 16));
			const character =
				name === undefined ? undefined : NAMED_ENTITIES.get(name);
			if (character === undefined)
				throw new Error(`Unexpected entity ${entity}.`);
			return character;
		},
	);
}

const NAMED_ENTITIES: ReadonlyMap<string, string> = new Map([
	["lt", "<"],
	["gt", ">"],
	["quot", '"'],
	["amp", "&"],
]);

const WINDOWS_1252 = new TextDecoder("windows-1252");

/** HTML maps a reference in the C1 range to its Windows-1252 character. */
function fromCodePoint(codePoint: number): string {
	if (
		codePoint === 0 ||
		codePoint > 0x10ffff ||
		(codePoint >= 0xd800 && codePoint <= 0xdfff)
	) {
		return "\uFFFD";
	}
	return codePoint >= 0x80 && codePoint <= 0x9f
		? WINDOWS_1252.decode(Uint8Array.of(codePoint))
		: String.fromCodePoint(codePoint);
}
