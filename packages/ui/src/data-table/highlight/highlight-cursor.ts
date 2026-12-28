import {
	type KeyboardEvent,
	type RefCallback,
	type RefObject,
	useCallback,
	useLayoutEffect,
	useRef,
	useState,
} from "react";
import { TEXT_FIELDS } from "../../lib/key-target";
import { isOwnEvent } from "../../lib/own-event";
import type { HighlightStore } from "./highlight-store";
import {
	extendSelection,
	type HighlightItem,
	selectAllItems,
	selectRangeTo,
	selectionOf,
	shownSelection,
	type ShownList,
	toggleItem,
} from "./selection";

export type HighlightStep = "next" | "previous";

export interface HighlightCursor {
	readonly store: HighlightStore;
	/** Put it on the list's root element: the cursor finds the items
	 *  inside it. */
	readonly containerRef: RefCallback<HTMLDivElement>;
	/** The root element, or `null` while the page shows no list. */
	readonly container: HTMLDivElement | null;
	/** Keyboard: highlight the next item, focus it, and scroll it into view. */
	move: (step: HighlightStep) => void;
	/** The item that `move` goes to from the item `from`, without a move:
	 *  a peek steps through the rows in the order of the list. */
	step: (from: string | undefined, step: HighlightStep) => string | undefined;
	/** Pointer or focus: highlight the item. The focus moves along only
	 *  when it is already in the list, so `Enter` opens the item the user
	 *  sees. A text field in the list keeps the focus. */
	highlight: (id: string) => void;
	/** Focus the highlighted item and scroll it into view. `false` when
	 *  no item is highlighted or the list does not show it. */
	focusHighlighted: () => boolean;
	/** The selection of a list whose rows take many-row actions. `undefined` for a list without one. */
	readonly selection: SelectionCursor | undefined;
}

export interface SelectionCursor {
	/** The key of the rows that the list shows: its filters, sort, page,
	 *  and grouping. Another view reads the selection as empty. */
	readonly view: string;
	/** Adds the item `id` to the selection, or takes it out. */
	toggle: (id: string) => void;
	/** Keyboard: moves the highlight and grows or shrinks the selected
	 *  range with it, as Shift with an arrow key. */
	extend: (step: HighlightStep) => void;
	/** Selects the items from the last toggled item to `id`, as Shift
	 *  with a click. */
	selectTo: (id: string) => void;
	/** Selects each shown item of the list. */
	selectAll: () => void;
	clear: () => void;
	/** The key handler of the list root: `Escape` clears the selection.
	 *  The global `Escape` command blurs a field, so the list handles the
	 *  key on its own root. */
	onKeyDown: (event: KeyboardEvent<HTMLElement>) => void;
}

function firstShown(list: ReadonlyArray<HighlightItem>): string | undefined {
	return list.find((item) => !item.hidden)?.id;
}

/**
 * The shown item after `current`, stopped at both ends. The first shown
 * item when no item is highlighted. A highlighted item that a closed
 * group hides keeps its place, so the step goes on from there.
 */
export function stepHighlight(
	items: ReadonlyArray<HighlightItem>,
	current: string | undefined,
	step: HighlightStep,
): string | undefined {
	const index = items.findIndex((item) => item.id === current);
	if (index === -1) return firstShown(items);
	const before = items.slice(0, index).toReversed();
	const after = items.slice(index + 1);
	const [ahead, behind] = step === "next" ? [after, before] : [before, after];
	const target = firstShown(ahead);
	if (target !== undefined) return target;
	return items[index]?.hidden ? firstShown(behind) : current;
}

/** Moves the highlight of `store` over the items that the list renders,
 *  in their document order. The keys skip an item inside a closed
 *  group. */
export function useHighlightCursor(
	store: HighlightStore,
	selection?: { view: string },
): HighlightCursor {
	// The list can mount after its owner, so the observers need a render to
	// start on it. A mount effect calls the methods before that render, so
	// they read the element from a ref.
	const [container, setContainer] = useState<HTMLDivElement | null>(null);
	const elementRef = useRef<HTMLDivElement>(null);
	const containerRef = useCallback((element: HTMLDivElement | null) => {
		elementRef.current = element;
		setContainer(element);
	}, []);

	const focusHighlighted = () => {
		const { id } = store.getState();
		const item =
			id === undefined ? undefined : findItem(elementRef.current, id);
		if (!item) return false;
		focusItem(item);
		item.scrollIntoView({ block: "nearest" });
		return true;
	};

	// `useCanStep` observes the list again each time `step` changes.
	const step = useCallback(
		(from: string | undefined, direction: HighlightStep) =>
			stepHighlight(highlightItems(elementRef.current), from, direction),
		[],
	);

	const move = (direction: HighlightStep) => {
		const id = step(store.getState().id, direction);
		if (id === undefined) return;
		store.setState({ id });
		focusHighlighted();
	};

	const highlight = (id: string) => {
		if (store.getState().id === id) return;
		store.setState({ id });
		const list = elementRef.current;
		const active = document.activeElement;
		if (active === null || !list?.contains(active)) return;
		if (active.closest(TEXT_FIELDS) !== null) return;
		const item = findItem(list, id);
		if (item && !item.contains(active)) focusItem(item);
	};

	useShownSelection(store, selection?.view, container);
	const selectionCursor = useSelectionCursor(store, selection?.view, {
		container: elementRef,
		step,
		focusHighlighted,
	});

	return {
		store,
		containerRef,
		container,
		move,
		step,
		highlight,
		focusHighlighted,
		selection: selectionCursor,
	};
}

/** Keeps only the rendered rows in the selection of `view`. A row that a save or another member moves out of the list
 *  leaves the selection at once, so it comes back unselected. */
function useShownSelection(
	store: HighlightStore,
	view: string | undefined,
	container: HTMLDivElement | null,
): void {
	// oxlint-disable-next-line effects/no-direct-effect -- observes the rendered rows of the list container
	useLayoutEffect(() => {
		if (view === undefined || container === null) return;
		const prune = () => {
			const held = selectionOf(store.getState().selection, view);
			if (held === null) return;
			const kept = shownSelection(held, {
				view,
				items: highlightItems(container),
			});
			if (kept?.ids.size !== held.ids.size) store.setState({ selection: kept });
		};
		prune();
		const observer = new MutationObserver(prune);
		observer.observe(container, { subtree: true, childList: true });
		return () => observer.disconnect();
	}, [store, view, container]);
}

interface CursorParts {
	container: RefObject<HTMLDivElement | null>;
	step: HighlightCursor["step"];
	focusHighlighted: () => boolean;
}

/** The selection cursor of the list `view`, or `undefined` for a list
 *  without selection. A hook, so the React Compiler lets it take the
 *  container ref. */
function useSelectionCursor(
	store: HighlightStore,
	view: string | undefined,
	{ container, step, focusHighlighted }: CursorParts,
): SelectionCursor | undefined {
	if (view === undefined) return undefined;
	const list = (): ShownList => ({
		view,
		items: highlightItems(container.current),
	});
	const current = (shown = list()) =>
		shownSelection(store.getState().selection, shown);
	const clear = () => store.setState({ selection: null });
	return {
		view,
		toggle: (id) =>
			store.setState({ selection: toggleItem(current(), view, id) }),
		extend: (direction) => {
			const { id: from } = store.getState();
			const to = step(from, direction);
			if (to === undefined) return;
			const shown = list();
			store.setState({
				id: to,
				selection: extendSelection(shown, current(shown), from, to),
			});
			focusHighlighted();
		},
		selectTo: (id) => {
			const shown = list();
			store.setState({
				id,
				selection: selectRangeTo(shown, current(shown), id),
			});
		},
		selectAll: () => store.setState({ selection: selectAllItems(list()) }),
		clear,
		onKeyDown: (event) => {
			// A portalled menu of a row keeps its Escape.
			if (
				event.key !== "Escape" ||
				event.defaultPrevented ||
				!isOwnEvent(event)
			) {
				return;
			}
			if (current() === null) return;
			event.preventDefault();
			clear();
		},
	};
}

function renderedItems(container: HTMLElement | null): HTMLElement[] {
	if (!container) return [];
	// oxlint-disable-next-line dom/no-element-search -- the order of the rendered rows is the order of the keys, and the search stays in the element of the list.
	return [...container.querySelectorAll<HTMLElement>("[data-row-id]")];
}

function highlightItems(container: HTMLElement | null): HighlightItem[] {
	return renderedItems(container).flatMap((item) =>
		item.dataset.rowId === undefined
			? []
			: [{ id: item.dataset.rowId, hidden: isHidden(item) }],
	);
}

/** The shown item with `id`. An item in a closed group takes no focus. */
function findItem(
	container: HTMLElement | null,
	id: string,
): HTMLElement | undefined {
	return renderedItems(container).find(
		(item) => item.dataset.rowId === id && !isHidden(item),
	);
}

function isHidden(item: HTMLElement): boolean {
	return item.closest("[hidden]") !== null;
}

/** An item's tab stop is the item itself, the one element inside it that
 *  has `tabIndex` 0 (the first linked cell of a `DataTable` row), or its
 *  link (a `DataList` row). */
const TAB_STOP = '[tabindex="0"], a[href]:not([tabindex])';

function focusItem(item: HTMLElement): void {
	const stop = item.matches(TAB_STOP)
		? item
		: // oxlint-disable-next-line dom/no-element-search -- the caller renders the link of a row, and the search stays in the row.
			item.querySelector<HTMLElement>(TAB_STOP);
	stop?.focus({ preventScroll: true });
}
