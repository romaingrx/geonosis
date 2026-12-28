import {
	type Accessor,
	compareItems,
	rankItem,
	rankings,
} from "@tanstack/match-sorter-utils";

export interface SearchText {
	value: string;
	keywords?: ReadonlyArray<string>;
}

/**
 * The score of a match on an acronym or on the letters in order. A loose
 * match finds an item, but the user did not type a word of it.
 */
export const LOOSE_MATCH_SCORE = rankings.ACRONYM;

/** The lowest score of an item that matches. */
export const MIN_MATCH_SCORE = rankings.MATCHES;

export interface Ranked<T> {
	item: T;
	score: number;
}

/** A keyboard types a straight apostrophe, and the texts of the app hold a curly one. */
function withStraightApostrophes(text: string): string {
	return text.replaceAll("’", "'");
}

const SEARCH_FIELDS: ReadonlyArray<Accessor<SearchText>> = [
	(text) => withStraightApostrophes(text.value),
	{
		accessor: (text) =>
			(text.keywords ?? []).map((keyword) => withStraightApostrophes(keyword)),
		maxRanking: rankings.CONTAINS,
	},
];

/**
 * match-sorter's rank of each item: an equal value, then a prefix, a word
 * prefix, a substring, an acronym, and the letters in order. A keyword
 * ranks as a substring at most, so a prefix of the value comes first.
 * Keeps the items that match, best match first. An empty search keeps
 * every item in its order.
 */
export function rankBySearch<T>(
	items: ReadonlyArray<T>,
	search: string,
	toText: (item: T) => SearchText,
): Ranked<T>[] {
	const query = withStraightApostrophes(search.trim());
	if (query === "") return items.map((item) => ({ item, score: 1 }));
	return items
		.map((item) => ({
			item,
			ranking: rankItem(toText(item), query, { accessors: SEARCH_FIELDS }),
		}))
		.filter(({ ranking }) => ranking.passed)
		.toSorted((a, b) => compareItems(a.ranking, b.ranking))
		.map(({ item, ranking }) => ({ item, score: ranking.rank }));
}

/**
 * Whether each word is in the text, in any order. A word must be at least
 * a substring of the value or of a keyword: a loose match on the letters
 * does not count.
 */
export function containsEveryWord(
	text: SearchText,
	words: ReadonlyArray<string>,
): boolean {
	return words.every(
		(word) =>
			rankItem(text, withStraightApostrophes(word), {
				accessors: SEARCH_FIELDS,
				threshold: rankings.CONTAINS,
			}).passed,
	);
}

/** The words of a search, without the spaces between them. */
export function searchWords(search: string): string[] {
	return search.trim().split(/\s+/u).filter(Boolean);
}
