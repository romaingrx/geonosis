/** One item of a list, in document order. A hidden item sits in a
 *  closed group. */
export interface HighlightItem {
	id: string;
	hidden: boolean;
}

/** The view of a list and the items that it renders, in document
 *  order. */
export interface ShownList {
	readonly view: string;
	readonly items: ReadonlyArray<HighlightItem>;
}

/** The range that a Shift step or a Shift click grows. */
interface SelectionRange {
	/** The item where the range starts: the last toggled item. A Shift
	 *  click spans from it. A list with no selection has no anchor, so a
	 *  toggle that takes out the last item ends the range too. */
	readonly anchor: string;
	/** The item where the range ends. A Shift step goes on from it only
	 *  while the highlight is still on it. When the highlight moves away,
	 *  the next Shift step starts a new range, and a Shift click still
	 *  spans from the anchor. */
	readonly head: string;
	/** The selection before the range. */
	readonly base: ReadonlySet<string>;
}

declare const SELECTED: unique symbol;

/** The selected items of one view of a list. It holds one item or more:
 *  a list without a selection holds `null`. Only `selected` makes one. */
export type Selection = SelectionFields & { readonly [SELECTED]: true };

interface SelectionFields {
	/** The key of the rows that the list shows: its filters, sort, page,
	 *  and grouping. A selection of another view reads as `null`. */
	readonly view: string;
	readonly ids: ReadonlySet<string>;
	readonly range: SelectionRange | null;
}

export const NO_IDS: ReadonlySet<string> = new Set();

/** The one way to make a selection, so a selection never holds no
 *  items. */
function selected(
	view: string,
	ids: ReadonlySet<string>,
	range: SelectionRange | null,
): Selection | null {
	// oxlint-disable-next-line typescript/no-unsafe-type-assertion -- the size check is the proof of the brand.
	return ids.size === 0 ? null : ({ view, ids, range } as Selection);
}

/** The selection of `view`, or `null`. A change of the view drops the
 *  old selection. */
export function selectionOf(
	selection: Selection | null,
	view: string,
): Selection | null {
	return selection?.view === view ? selection : null;
}

/** The selection of `list`: only the items that the list renders. A row
 *  that left the list, such as a deleted row or a row that a save moved
 *  out of the view, drops out. A range that loses its anchor or its head
 *  ends. A write starts from it, so the store keeps no row that the list
 *  does not render. */
export function shownSelection(
	selection: Selection | null,
	{ view, items }: ShownList,
): Selection | null {
	const current = selectionOf(selection, view);
	if (current === null) return null;
	const rendered = new Set(items.map((item) => item.id));
	return keepItems(current, (id) => rendered.has(id));
}

/** Takes the items `ids` out, such as deleted rows. A range that loses
 *  its anchor or its head ends. */
export function withoutItems(
	selection: Selection,
	ids: ReadonlyArray<string>,
): Selection | null {
	const removed = new Set(ids);
	return keepItems(selection, (id) => !removed.has(id));
}

/** The selection with only the items that `keeps` accepts. The base of the
 *  range loses the others too, or a longer range would select them again. */
function keepItems(
	{ view, ids, range }: Selection,
	keeps: (id: string) => boolean,
): Selection | null {
	const keep = (all: ReadonlySet<string>) =>
		new Set([...all].filter((id) => keeps(id)));
	// Not `kept.has`: a toggle that takes an item out leaves the anchor there.
	const keepsRange = range !== null && keeps(range.anchor) && keeps(range.head);
	return selected(
		view,
		keep(ids),
		keepsRange ? { ...range, base: keep(range.base) } : null,
	);
}

/** Adds `id` to the selection of `view`, or takes it out. The range
 *  starts again from `id`. */
export function toggleItem(
	selection: Selection | null,
	view: string,
	id: string,
): Selection | null {
	const ids = new Set(selection?.ids);
	if (!ids.delete(id)) ids.add(id);
	return selected(view, ids, { anchor: id, head: id, base: ids });
}

/**
 * Grows the range from `from` to `to`, as Shift with an arrow key does. A
 * step back toward the anchor takes the item out again. A highlight that
 * moved away from the head of the range starts a new range from `from`.
 */
export function extendSelection(
	list: ShownList,
	selection: Selection | null,
	from: string | undefined,
	to: string,
): Selection | null {
	const range = selection?.range ?? null;
	const continues = range !== null && range.head === from;
	return spanTo(
		list,
		continues ? range : { anchor: from ?? to, base: selection?.ids ?? NO_IDS },
		to,
	);
}

/** Selects the items from the anchor to `to`, as Shift with a click
 *  does. Without an anchor, it selects `to`. */
export function selectRangeTo(
	list: ShownList,
	selection: Selection | null,
	to: string,
): Selection | null {
	return spanTo(
		list,
		selection?.range ?? { anchor: to, base: selection?.ids ?? NO_IDS },
		to,
	);
}

/** Selects each shown item. An item of a closed group stays out, so an
 *  action never runs on a row that the user cannot see. */
export function selectAllItems({ view, items }: ShownList): Selection | null {
	return selected(
		view,
		new Set(items.filter((item) => !item.hidden).map((item) => item.id)),
		null,
	);
}

function spanTo(
	{ view, items }: ShownList,
	{ anchor, base }: Pick<SelectionRange, "anchor" | "base">,
	to: string,
): Selection | null {
	return selected(
		view,
		new Set([...base, ...shownBetween(items, anchor, to)]),
		{ anchor, head: to, base },
	);
}

/** The shown items from `from` to `to`, both included, in either order.
 *  Only `to` when `from` is not in the list. */
function shownBetween(
	items: ReadonlyArray<HighlightItem>,
	from: string,
	to: string,
): string[] {
	const ids = items.map((item) => item.id);
	const start = ids.indexOf(from);
	const end = ids.indexOf(to);
	if (start === -1 || end === -1) return [to];
	return items
		.slice(Math.min(start, end), Math.max(start, end) + 1)
		.filter((item) => !item.hidden)
		.map((item) => item.id);
}
