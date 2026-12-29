/**
 * Group items by key. The groups follow the first occurrence of each
 * key, and each group keeps the order of its items.
 */
export function groupInOrder<T, K>(
	items: ReadonlyArray<T>,
	keyOf: (item: T) => K,
): Map<K, T[]> {
	const groups = new Map<K, T[]>();
	for (const item of items) {
		const key = keyOf(item);
		const group = groups.get(key);
		if (group) group.push(item);
		else groups.set(key, [item]);
	}
	return groups;
}
