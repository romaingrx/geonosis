import { replaceEqualDeep } from "@tanstack/react-query";

/** Fields that are only valid together. A change to one of them sends all. */
export type FieldGroups<T> = ReadonlyArray<ReadonlyArray<keyof T>>;

/**
 * The top-level entries of `next` whose value differs from `base`, plus the
 * other members of each group that holds a changed entry.
 *
 * `replaceEqualDeep` returns its first argument when both are deeply equal,
 * so an untouched array or nested object counts as unchanged.
 */
export function changedValues<T extends object>(
	next: T,
	base: T,
	groups: FieldGroups<T> = [],
): Partial<T> {
	// oxlint-disable-next-line typescript/no-unsafe-type-assertion -- `Object.keys` types the keys of `T` as plain strings.
	const all = Object.keys(next) as (keyof T)[];
	const sent = new Set(
		all.filter((key) => replaceEqualDeep(base[key], next[key]) !== base[key]),
	);
	for (const group of groups) {
		if (group.some((key) => sent.has(key))) {
			for (const key of group) sent.add(key);
		}
	}
	const changed: Partial<T> = {};
	for (const key of sent) changed[key] = next[key];
	return changed;
}
