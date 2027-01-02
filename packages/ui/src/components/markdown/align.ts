import { diffArrays } from "diff";

/** Past this, the comparison takes the browser too long. */
const TIMEOUT_MS = 500;

/** What stands in the same place before and after. */
export type Pair<T> =
	| { before: T; after: T }
	| { before: T; after?: never }
	| { before?: never; after: T };

/** Pairs the items that are the same, and keeps the order of both lists. What
 *  was removed comes before what took its place. */
export function align<T>(
	before: readonly T[],
	after: readonly T[],
	isSame: (before: T, after: T) => boolean,
): Pair<T>[] {
	const parts = diffArrays([...before], [...after], {
		comparator: isSame,
		timeout: TIMEOUT_MS,
	});
	if (parts === undefined) {
		return [
			...before.map((one) => ({ before: one })),
			...after.map((one) => ({ after: one })),
		];
	}
	const olds = [...before];
	const news = [...after];
	return parts.flatMap(({ count, added, removed }): Pair<T>[] => {
		const gone = added ? [] : olds.splice(0, count);
		const come = removed ? [] : news.splice(0, count);
		if (removed) return gone.map((one) => ({ before: one }));
		return come.map((one, index) => {
			const old = gone[index];
			return old === undefined ? { after: one } : { before: old, after: one };
		});
	});
}
