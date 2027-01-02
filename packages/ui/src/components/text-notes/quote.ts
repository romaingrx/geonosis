/** Words in a text, with some of the text around them. The names are those of
 *  the `TextQuoteSelector` of the W3C Web Annotation model. */
export interface TextQuote {
	exact: string;
	prefix: string;
	suffix: string;
}

const CONTEXT = 32;

/** So many characters are the same by chance only rarely. */
const NEARBY = 4;
const LONG = 16;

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

/** Where the quote is. When its words come more than once, the text around
 *  them decides. Short words with other text around them are not the quote.
 *  Spaces do not count, because a page and its source break their lines in
 *  different places. */
export function findQuote(
	source: string,
	quote: TextQuote,
): { start: number; end: number } | null {
	const text = withoutSpaces(source);
	const exact = withoutSpaces(quote.exact);
	const before = reversed(withoutSpaces(quote.prefix));
	const after = withoutSpaces(quote.suffix);
	const isLikely = (start: number, score: number) =>
		score >= NEARBY ||
		exact.length >= LONG ||
		(before === "" && start === 0) ||
		(after === "" && start + exact.length === text.length) ||
		before + after === "";
	let best: { start: number; score: number } | null = null;
	let start = exact === "" ? -1 : text.indexOf(exact);
	while (start !== -1) {
		const end = start + exact.length;
		const score =
			sharedStart(
				before,
				reversed(text.slice(Math.max(0, start - before.length), start)),
			) + sharedStart(after, text.slice(end, end + after.length));
		if (isLikely(start, score) && (best === null || score > best.score))
			best = { start, score };
		start = text.indexOf(exact, start + 1);
	}
	if (best === null) return null;
	const places = Array.from(source.matchAll(/\S/g), ({ index }) => index);
	const first = places[best.start];
	const last = places[best.start + exact.length - 1];
	if (first === undefined || last === undefined) return null;
	return { start: first, end: last + 1 };
}
