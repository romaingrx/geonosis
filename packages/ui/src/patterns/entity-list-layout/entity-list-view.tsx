import type { ReactNode } from "react";
import { cn } from "../../lib/utils";
import { EntityListLayout } from "./entity-list-layout";

/**
 * Props for {@link EntityListView}.
 *
 * When `title` is provided, the composite wraps its output in
 * `EntityListLayout` (standalone page — Runs). When omitted, it
 * renders headerless so the caller's own shell owns the header
 * (embedded tab — Members inside the organization settings).
 */
export interface EntityListViewProps {
	/** The rows: a `DataTable`, or a `DataList` for a list with groups.
	 *  Give it the no-results slot for a filter or a search that matches
	 *  no row. */
	body: ReactNode;
	/**
	 * The name of the list page. Omit to render headerless (embedded-in-tab
	 * mode) — the caller's outer layout owns the header instead.
	 */
	title?: string;
	/** The main action of the page, after the view controls. Hidden while
	 *  the list is empty: the `empty` slot must give the action. */
	actions?: ReactNode;
	/** Saved-view tabs, at the start of the control row. Hidden with the
	 *  rest of the chrome when the list is truly empty. */
	viewTabs?: ReactNode;
	/** The search of the list, in the control row before the view
	 *  controls. A phone puts it on a line of its own. Hidden when the
	 *  list is truly empty. */
	toolbar?: ReactNode;
	/**
	 * Secondary row for active filter chips (progressive disclosure).
	 * Rendered below the control row, above the table. The caller decides
	 * when to mount it — typically "filter panel open OR any filter
	 * applied". Omit entirely for entities without filters.
	 */
	filters?: ReactNode;
	/** Pagination control — usually `<DataTablePagination table={table} />`. */
	pagination?: ReactNode;
	/**
	 * `true` when the list is truly empty (no filters, no search, total
	 * count is zero). Triggers the big-empty-state render instead of
	 * the table. Consumers derive this from `useEntityTable().isEmpty`
	 * (which already accounts for filters + search).
	 */
	isEmpty: boolean;
	/** Big empty-state content shown when `isEmpty === true`. */
	empty: ReactNode;
	/** View-state controls for this list: the filter menu and the view
	 *  settings from `useEntityTable().trailingSlot`. They sit at the
	 *  right end of the control row, in title and headerless mode. */
	viewControls?: ReactNode;
	/** Per-slot wrapper className overrides — wraps each slot in a
	 *  `<div>` so callers can pad slots independently of the table
	 *  (e.g. `{ pills: "px-4", pagination: "px-4" }` to indent chrome
	 *  while the table stays full-bleed). */
	classNames?: {
		toolbar?: string;
		pills?: string;
		body?: string;
		pagination?: string;
	};
}

/**
 * Connected list-page orchestrator. Owns the branching every entity
 * page re-implements:
 *
 *   - truly empty (no data at all) → big empty-state, no toolbar, no
 *     pagination;
 *   - normal → toolbar + (optional) filter row + body + pagination.
 *
 * Entity-agnostic — composes `EntityListLayout` around the body
 * without knowing about URL state or any specific row shape. Pair
 * with `useEntityTable` upstream for the full "~50 lines per entity
 * page" story.
 */
export function EntityListView({
	body,
	title,
	actions,
	viewTabs,
	toolbar,
	filters,
	pagination,
	isEmpty,
	empty,
	viewControls,
	classNames,
}: EntityListViewProps) {
	const isHeaderless = title === undefined;
	const slotClassNames = classNames ?? NO_SLOT_CLASSNAMES;

	// From md up, the body scrolls on both axes. A table inside it must not
	// scroll on its own: a gesture that starts on a nested scroller stays on
	// it, so the list would drift sideways and stop scrolling down. The fade
	// of the table goes on the body too, as a mask on the table would clip
	// the columns past its box. A phone shows the rows as a list, and the
	// page scrolls them.
	const bodySlot = wrapWithClass(
		isEmpty ? empty : body,
		cn(
			"min-h-0 min-w-0 flex-1 md:overflow-auto",
			"md:**:data-[slot=table-container]:overflow-visible",
			"md:[&_[data-slot=data-table]_[data-slot=table-container]]:mask-none",
			"md:has-data-fade-end:scroll-fade-x-end",
			slotClassNames.body,
		),
	);
	// The pagination stays under the scroller, so a scroll never moves it.
	const paginationSlot = isEmpty
		? null
		: wrapWithClass(pagination, cn("shrink-0", slotClassNames.pagination));
	const content = (
		<>
			{bodySlot}
			{paginationSlot}
		</>
	);

	const controlRow = renderControlRow({
		viewTabs,
		toolbar,
		viewControls,
		actions,
	});

	const controlSlot = wrapWithClass(controlRow, slotClassNames.toolbar);
	const pillsSlot = wrapWithClass(filters, slotClassNames.pills);

	const toolbarPanel =
		!isEmpty && (controlSlot || pillsSlot) ? (
			<div
				data-slot="entity-list-toolbar"
				className="flex min-w-0 shrink-0 flex-col gap-2"
			>
				{controlSlot}
				{pillsSlot}
			</div>
		) : undefined;

	if (isHeaderless) {
		return (
			<div
				data-slot="entity-list-view"
				className="flex min-h-0 min-w-0 flex-1 flex-col gap-4 overflow-hidden"
			>
				{toolbarPanel}
				{content}
			</div>
		);
	}

	return (
		<EntityListLayout
			className="md:flex md:min-h-0 md:flex-1 md:flex-col"
			title={title}
			toolbar={toolbarPanel}
		>
			{content}
		</EntityListLayout>
	);
}

const NO_SLOT_CLASSNAMES: NonNullable<EntityListViewProps["classNames"]> = {};

/** Would this node paint anything? `null`/`undefined`/`false` are
 *  React no-renders — gating on it avoids reserving chrome space for
 *  an empty slot. */
function isRenderable(node: ReactNode): boolean {
	return node != null && node !== false;
}

/** One control row, as in Linear: the views on the left; the search,
 *  the view controls, and the main action on the right. The views shrink
 *  (`min-w-0`), so their chips scroll and the controls stay. Below `lg`
 *  the search takes a line of its own, and a phone also gives the views
 *  a line, so the views keep their width. */
function renderControlRow({
	viewTabs,
	toolbar,
	viewControls,
	actions,
}: Pick<
	EntityListViewProps,
	"viewTabs" | "toolbar" | "viewControls" | "actions"
>): ReactNode {
	const hasViewTabs = isRenderable(viewTabs);
	const hasControls = isRenderable(viewControls) || isRenderable(actions);
	if (!hasViewTabs && !toolbar && !hasControls) return null;
	return (
		<div
			data-slot="entity-list-control-row"
			className="flex flex-wrap items-center gap-2 lg:flex-nowrap"
		>
			{hasViewTabs && (
				<div className="min-w-0 flex-1 max-md:basis-full">{viewTabs}</div>
			)}
			{toolbar && (
				<div className="max-lg:order-last max-lg:basis-full lg:w-64">
					{toolbar}
				</div>
			)}
			{hasControls && (
				<div
					data-slot="entity-list-view-controls"
					className="ml-auto flex shrink-0 items-center gap-1"
				>
					{viewControls}
					{isRenderable(actions) && (
						<div className="ms-1 flex empty:hidden">{actions}</div>
					)}
				</div>
			)}
		</div>
	);
}

function wrapWithClass(
	node: ReactNode,
	className: string | undefined,
): ReactNode {
	if (node == null || node === false) return node;
	if (!className) return node;
	return <div className={className}>{node}</div>;
}
