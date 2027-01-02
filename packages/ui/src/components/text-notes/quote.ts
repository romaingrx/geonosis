/** Words in a text, with some of the text around them. The names are those of
 *  the `TextQuoteSelector` of the W3C Web Annotation model. */
export interface TextQuote {
	exact: string;
	prefix: string;
	suffix: string;
}

const CONTEXT = 32;

/** JSON cannot carry half of an emoji, which a cut can leave at an end. */
const withoutHalves = (text: string) =>
	text.replaceAll(/^[\uDC00-\uDFFF]|[\uD800-\uDBFF]$/g, "");

/** The quote of `text` from `start` to `end`, without the spaces at its ends. */
export function quoteOf(
	text: string,
	start: number,
	end: number,
): TextQuote | null {
	const selected = text.slice(start, end);
	const exact = selected.trim();
	if (exact === "") return null;
	const from = start + selected.indexOf(exact);
	const to = from + exact.length;
	return {
		exact,
		prefix: withoutHalves(text.slice(Math.max(0, from - CONTEXT), from)),
		suffix: withoutHalves(text.slice(to, to + CONTEXT)),
	};
}

function sharedStart(one: string, other: string): number {
	let length = 0;
	while (length < one.length && one[length] === other[length]) length += 1;
	return length;
}

const reversed = (text: string) => text.split("").toReversed().join("");

const withoutSpaces = (text: string) => text.replaceAll(/\s/g, "");

const isCut = (before: string, after: string) =>
	/[\p{L}\p{N}]$/u.test(before) && /^[\p{L}\p{N}]/u.test(after);

/** Where the quote is, but not inside a longer word. When its words come more
 *  than once, the text around them decides. Spaces do not count, because a page
 *  and its source break their lines in different places. */
export function findQuote(
	source: string,
	quote: TextQuote,
): { start: number; end: number } | null {
	const text = withoutSpaces(source);
	const exact = withoutSpaces(quote.exact);
	const before = reversed(withoutSpaces(quote.prefix));
	const after = withoutSpaces(quote.suffix);
	const places = Array.from(source.matchAll(/\S/g), ({ index }) => index);
	const isPartOfWord = (from: number, to: number) =>
		(isCut(source.slice(Math.max(0, from - 2), from), quote.exact) &&
			!isCut(quote.prefix, quote.exact)) ||
		(isCut(quote.exact, source.slice(to)) && !isCut(quote.exact, quote.suffix));
	let best: { start: number; end: number; score: number } | null = null;
	let start = exact === "" ? -1 : text.indexOf(exact);
	while (start !== -1) {
		const end = start + exact.length;
		const score =
			sharedStart(
				before,
				reversed(text.slice(Math.max(0, start - before.length), start)),
			) + sharedStart(after, text.slice(end, end + after.length));
		const from = places[start];
		const last = places[end - 1];
		if (
			from !== undefined &&
			last !== undefined &&
			score > (best?.score ?? -1) &&
			!isPartOfWord(from, last + 1)
		)
			best = { start: from, end: last + 1, score };
		start = text.indexOf(exact, start + 1);
	}
	return best;
}
