import type {
	ColumnPinningState,
	ColumnVisibilityState,
	RowData,
} from "@tanstack/react-table";
import { Fragment, type ReactNode } from "react";
import { Heading } from "../../components/heading";
import { Text } from "../../components/text";
import { cn } from "../../lib/utils";
import { NoValue } from "../../value/no-value";
import { DataTableColumnHeader } from "./data-table-column-header";
import type { DataTableColumnDef } from "./table-types";

/**
 * One declarative entry describing a single field of an entity. Drives
 * **every** surface that field appears on:
 *
 * - the table column (`table` slot)
 * - the detail row or the details grid (`detail` slot)
 * - the row of a list in groups (`list` slot)
 * - the visibility / ordering menus (label, group, sortable flag)
 *
 * Authoring convention: feature folders export an array of
 * `EntityFieldSpec<TRow>` literals, optionally folding in factory
 * outputs (`createdAtField`, `createdByField`, …). The same array is
 * passed to {@link buildColumns} (table) and {@link DetailSectionList}
 * (detail panel) so labels and grouping cannot drift between surfaces.
 *
 * Shared concerns live at the top level:
 *
 * - `id` — TanStack column id, URL ordering token, visibility-menu
 *   key, detail-row key. The single canonical key for this field.
 * - `label` — user-facing label across surfaces.
 * - `group` — section heading for both menus and detail-panel
 *   dividers. Detail-panel sections appear only when the section
 *   contains at least one rendered row (see {@link DetailSectionList}).
 *
 * Surface-specific concerns are nested so they don't leak: a
 * detail-only field has no `table`; a column with no detail row has
 * no `detail`. Both can coexist when the field maps cleanly to both.
 *
 * `TSortId` is the set of ids the endpoint sorts on (see {@link SortId}).
 * A spec can set `table.sortable` only when its `id` is in that set, so a
 * typo or a server removal fails the type check.
 */
export type EntityFieldSpec<
	TRow extends RowData,
	TSortId extends string = never,
> = EntityFieldBase<TRow> & (UnsortedField<TRow> | SortedField<TRow, TSortId>);

/** The ascending values of a generated sort enum: the ids of the sortable
 *  fields, e.g. `SortId<ProjectsListSortEnum>`. */
export type SortId<TSort extends string> = Exclude<TSort, `-${string}`>;

interface EntityFieldBase<TRow extends RowData> {
	/** User-facing label across surfaces. Falls back to this when the
	 *  table header / detail label aren't separately set. */
	label: string;
	/** Section heading. Drives visibility-menu groups + detail-panel
	 *  section dividers (emergent — see :func:`DetailSectionList`). */
	group?: string;
	/** Detail-panel slot. Omit for table-only fields. */
	detail?: DetailFieldDef<TRow>;
	/** List-row slot. Omit for a field that a list row does not show. */
	list?: ListFieldDef<TRow>;
}

interface UnsortedField<TRow extends RowData> {
	/** Stable id — used as TanStack column id, visibility-menu key, and
	 *  detail-row key. */
	id: string;
	/** Table column slot. Omit for detail-only fields. */
	table?: TableFieldDef<TRow> & { sortable?: false };
}

interface SortedField<TRow extends RowData, TSortId extends string> {
	/** Also the URL ordering token. */
	id: TSortId;
	/** Server-side sortable column. */
	table: TableFieldDef<TRow> & { sortable: true };
}

interface TableFieldDef<TRow extends RowData> {
	/** Render the table cell for this field. */
	cell: (row: TRow) => ReactNode;
	/** Override for the column header — falls back to the spec
	 *  ``label``. Pass a ReactNode for richer headers (e.g. unit
	 *  subtitle on metric columns). */
	header?: ReactNode;
	/** Extra content rendered at the top of the column-header dropdown
	 *  (above Sort/Pin/Hide). Opaque node — used by metric columns to
	 *  surface the metric description + version when the header is
	 *  clicked. Falls through to {@link DataTableColumnHeader}'s `info`. */
	headerInfo?: ReactNode;
	/** Pin/unpin from the column header dropdown. Defaults to true. */
	pinnable?: boolean;
	/** Initial pin state. */
	defaultPin?: "start" | "end";
	/** Hide by default; user opts in via the visibility menu. */
	defaultVisible?: boolean;
	/** Lock the column on (visibility menu disables the toggle). */
	required?: boolean;
	/** Cell + header alignment. */
	align?: "left" | "right" | "center";
	/** Pixel width hint forwarded to TanStack's ``size``. */
	width?: number;
	/** Default `true`. Set `false` for `flex-wrap` chip lists or a
	 *  cell whose interactive control's focus ring must escape it. */
	truncate?: boolean;
	/** Default `true`. Set `false` for a cell that holds its own link or
	 *  control, so the cell does not open the row. */
	rowLink?: boolean;
	/**
	 * Skeleton row dimensions for this column's loading state. Mirrors
	 * the loaded cell content — e.g. media columns set
	 * ``skeletonHeight: 32`` so the row's intrinsic height matches the
	 * 32×64 media footprint and the swap doesn't jump.
	 */
	skeletonHeight?: number | string;
	skeletonWidth?: number | string;
}

export interface DetailFieldDef<TRow> {
	/** Render the detail-panel value. */
	render: (row: TRow) => ReactNode;
	/** Predicate gate. Defaults to ``true`` (always render); set to
	 *  hide the row when the field has no value, collapsing empty
	 *  sections automatically. */
	condition?: (row: TRow) => boolean;
	/** Override for the detail-row label. Falls back to the spec
	 *  ``label``. A ReactNode (not just a string) so a metric row can
	 *  render a rich `<MetricLabel>` with its description hovercard.
	 *  The spec's top-level ``label`` stays the plain string for the
	 *  visibility/ordering menus and aria. */
	label?: ReactNode;
	/** In edit mode, replaces ``render`` and ignores ``condition``. */
	edit?: (row: TRow) => ReactNode;
	/** In edit mode, the predicate gate of ``edit``. Defaults to ``true``:
	 *  set it to hide an editor that does not apply to the row. */
	editCondition?: (row: TRow) => boolean;
	/** ``block`` puts the value under its label, at full width. */
	layout?: "row" | "block";
	/** A field that usually holds a default. The details grid shows it
	 *  only after "Show more". */
	onDemand?: boolean | ((row: TRow) => boolean);
	/** The value shows in the row of its closed group, or the result of
	 *  the function when the row needs another form. A group with a
	 *  summary field starts closed in the details grid. */
	summary?: true | ((row: TRow) => ReactNode);
}

/** The fixed widths of a list column, on the spacing scale. */
export type ListColumnWidth = 4 | 5 | 9 | 24 | 28 | 36;

interface ListFieldBase<TRow> {
	/** `null` is an empty field. A `DataList` row shows `<NoValue />` in
	 *  its place, except after the title. A phone row leaves it out. */
	render: (row: TRow) => ReactNode;
	/** The row hides the field on a screen narrower than this breakpoint. */
	hideBelow?: "sm" | "md" | "lg";
}

/**
 * Where a field sits in a row of a `DataList`. The places go from left to
 * right: `id`, `leading`, `title`, `after-title`, `detail`, `meta`. The fields of one
 * place keep the order of the specs.
 *
 * - `id`: the identifier, in a column that all rows share.
 * - `leading`: a glyph before the title. `width` defaults to 9.
 * - `title`: the name of the record. It takes the free space.
 * - `after-title`: a short value after the title, such as a key.
 * - `detail`: what the record belongs to, such as the issue of a run. A row of
 *   a card shows it on a line under the title. A narrow row cuts it first.
 * - `meta`: a supporting value in a column on the right. Without `width`,
 *   the column takes the width of its value.
 */
export type ListFieldDef<TRow> = ListFieldBase<TRow> &
	(
		| { place: "id" | "title" | "after-title" | "detail" }
		| { place: "leading"; width?: ListColumnWidth }
		| {
				place: "meta";
				width?: ListColumnWidth;
				align?: "left" | "center" | "right";
		  }
	);

/** A `list` renderer that gives `null`, the empty field, when `isSet`
 *  is false. A display component shows `<NoValue />` for a missing
 *  value itself, so a phone row cannot leave that value out. */
export function emptyUnless<TRow>(
	isSet: (row: TRow) => boolean,
	render: (row: TRow) => ReactNode,
): (row: TRow) => ReactNode {
	return (row) => (isSet(row) ? render(row) : null);
}

/**
 * Per-call args for entity-field factories (`createdAtField`,
 * `createdByField`, …). The factory bakes in the renderer, the id, and
 * the sort flag; the caller wires the accessor and overrides whichever
 * spec knobs they need (label, default visibility, …).
 *
 * `TValue` is the accessor's return type — left to the caller so each
 * field can carry whatever wire shape it accesses (`User | null`,
 * `string`, `ActionSummary | null`, …) without the base type pretending
 * to know.
 */
export interface EntityFieldFactoryArgs<TRow extends RowData, TValue> {
	/** Pulls the underlying value off the row. */
	accessor: (row: TRow) => TValue;
	/** Section heading shared with the visibility / detail surfaces. */
	group?: string;
	label?: string;
	defaultVisible?: boolean;
	/** Include a paired detail row for this field. Defaults to true. */
	detail?: boolean;
}

/**
 * Recipe consumed by :func:`defineValueField` — the factory-author's
 * side of the contract. The renderer operates on `NonNullable<TValue>`
 * (null/undefined are short-circuited to `<NoValue>`), so per-field
 * factories don't have to re-write the same null-guard.
 *
 * Stays **factory-internal**: callers see the per-factory function
 * (`createdAtField(...)`), never this recipe shape.
 */
type ValueFieldRecipe<TValue, TSortId extends string> = {
	/** Render the non-null value. */
	render: (value: NonNullable<TValue>) => ReactNode;
	/** Cell + header alignment forwarded to TanStack meta. */
	align?: "left" | "right" | "center";
	/** Set `false` when `render` returns its own link. */
	rowLink?: boolean;
} & ({ id: string; sortable?: false } | { id: TSortId; sortable: true });

/**
 * Shared "value-or-NoValue" factory builder. Bakes in:
 *
 * - null/undefined gating → `<NoValue>` in the cell, hidden detail row.
 * - the cell + detail-render symmetry (one `render` for both surfaces).
 * - the per-factory id / align / sortable. The caller passes the
 *   translated label.
 *
 * Returns a generic-over-`TRow` function so each call site binds the
 * row type from its `accessor`. A factory that needs an extra dependency,
 * such as a reactive `t`, wraps the returned function — see
 * `apps/web/src/components/tables/fields/timestamp-fields.tsx`.
 */
export function defineValueField<TValue, TSortId extends string = never>(
	recipe: ValueFieldRecipe<TValue, TSortId>,
) {
	return <TRow extends RowData>(
		args: EntityFieldFactoryArgs<TRow, TValue> & { label: string },
	): EntityFieldSpec<TRow, TSortId> => {
		const renderValue = (row: TRow): ReactNode => {
			const value = args.accessor(row);
			if (value == null) return null;
			return recipe.render(value);
		};
		const base = {
			label: args.label,
			group: args.group,
			...((args.detail ?? true) && {
				detail: {
					condition: (row: TRow) => args.accessor(row) != null,
					render: renderValue,
				},
			}),
		};
		const table = {
			cell: (row: TRow) => renderValue(row) ?? <NoValue />,
			...(recipe.align !== undefined && { align: recipe.align }),
			...(recipe.rowLink !== undefined && { rowLink: recipe.rowLink }),
			...(args.defaultVisible !== undefined && {
				defaultVisible: args.defaultVisible,
			}),
		};
		return recipe.sortable === true
			? { ...base, id: recipe.id, table: { ...table, sortable: true } }
			: { ...base, id: recipe.id, table };
	};
}

/**
 * `buildColumns` output — feeds the table (`columns` /
 * `defaultVisibility` / `defaultPinning`) and the surrounding chrome
 * (`columnOptions` / `orderingOptions` for the view-settings popover).
 */
export interface BuildColumnsResult<TRow extends RowData> {
	/** The specs that built the columns. A list row shows their `list`
	 *  slots. */
	fields: ReadonlyArray<EntityFieldSpec<TRow, string>>;
	columns: DataTableColumnDef<TRow>[];
	defaultVisibility: ColumnVisibilityState;
	defaultPinning: ColumnPinningState;
	columnOptions: ReadonlyArray<{
		id: string;
		label: string;
		group?: string;
		required?: boolean;
	}>;
	orderingOptions: ReadonlyArray<{
		value: string;
		label: string;
		group?: string;
	}>;
}

export interface BuildColumnsArgs<TRow extends RowData> {
	specs: ReadonlyArray<EntityFieldSpec<TRow, string>>;
}

/**
 * Pure transform from spec[] → TanStack column defs + default
 * visibility / pinning state + view-settings menu options.
 *
 * Specs without a ``table`` slot are skipped (they only contribute
 * detail rows). Group transitions only drive the visibility menu
 * headings (and the detail-panel section dividers); the table itself
 * stays divider-free so wide tables read as a single grid.
 *
 * No React calls beyond the renderer types — testable as a plain
 * function. A list without a field in the `list` title slot throws on
 * every screen, because a phone row shows the record by that title.
 */
export function buildColumns<TRow extends RowData>({
	specs,
}: BuildColumnsArgs<TRow>): BuildColumnsResult<TRow> {
	if (!specs.some((spec) => spec.list?.place === "title")) {
		throw new Error("A list needs a field with a `list` title slot.");
	}
	const columns: DataTableColumnDef<TRow>[] = [];
	const defaultVisibility: ColumnVisibilityState = {};
	const pinningStart: string[] = [];
	const pinningEnd: string[] = [];
	const columnOptions: Array<{
		id: string;
		label: string;
		group?: string;
		required?: boolean;
	}> = [];
	const orderingOptions: Array<{
		value: string;
		label: string;
		group?: string;
	}> = [];

	for (const spec of specs) {
		if (!spec.table) continue;
		const t = spec.table;

		const def: DataTableColumnDef<TRow> = {
			id: spec.id,
			// TanStack's `column.getCanSort()` short-circuits to `false`
			// when the column has no `accessorFn`, even with
			// `enableSorting: true`. Sorting is server-side
			// (`manualSorting: true` on the table), so the accessor's
			// return value is never read — a no-op factory is enough to
			// make `getCanSort()` agree with the spec and surface the
			// "Sort by" sub-menu in the column header dropdown.
			...(t.sortable === true && { accessorFn: () => null }),
			header: renderHeader(spec),
			cell: ({ row }) => t.cell(row.original),
			enableSorting: t.sortable === true,
			enablePinning: t.pinnable !== false,
			enableHiding: t.required !== true,
			meta: {
				align: t.align,
				...(t.truncate !== undefined && { truncate: t.truncate }),
				...(t.rowLink !== undefined && { rowLink: t.rowLink }),
				...(t.width !== undefined && { userWidth: t.width }),
				...(t.skeletonHeight !== undefined && {
					skeletonHeight: t.skeletonHeight,
				}),
				...(t.skeletonWidth !== undefined && {
					skeletonWidth: t.skeletonWidth,
				}),
			},
			...(t.width !== undefined && { size: t.width }),
		};
		columns.push(def);

		if (t.defaultVisible === false) defaultVisibility[spec.id] = false;
		if (t.defaultPin === "start") pinningStart.push(spec.id);
		else if (t.defaultPin === "end") pinningEnd.push(spec.id);

		columnOptions.push({
			id: spec.id,
			label: spec.label,
			group: spec.group,
			required: t.required,
		});

		if (t.sortable === true) {
			orderingOptions.push({
				value: spec.id,
				label: spec.label,
				group: spec.group,
			});
		}
	}

	return {
		fields: specs,
		columns,
		defaultVisibility,
		defaultPinning: { start: pinningStart, end: pinningEnd },
		columnOptions,
		orderingOptions,
	};
}

export interface DetailSectionListProps<TRow extends RowData> {
	specs: ReadonlyArray<EntityFieldSpec<TRow, string>>;
	row: TRow;
	editing?: boolean;
	className?: string;
	/** Wrapping component for each rendered row. Defaults to a
	 *  compact `<dl>` row with label/value layout — override to
	 *  customise per-section presentation (e.g. wider labels). */
	renderRow?: (args: DetailRowArgs<TRow>) => ReactNode;
	/** Wrapping component for section headings. Defaults to a small-
	 *  caps muted label. Override for larger headings on
	 *  primary surfaces. */
	renderSectionHeading?: (group: string) => ReactNode;
	/** What shows when no field is visible. By default, nothing shows. */
	empty?: ReactNode;
}

export function visibleDetailFields<TRow extends RowData>(
	specs: ReadonlyArray<EntityFieldSpec<TRow, string>>,
	row: TRow,
	editing = false,
): ReadonlyArray<EntityFieldSpec<TRow, string>> {
	return specs.filter((spec) => {
		if (!spec.detail) return false;
		if (editing && spec.detail.edit) {
			return spec.detail.editCondition?.(row) ?? true;
		}
		if (spec.detail.condition === undefined) return true;
		return spec.detail.condition(row);
	});
}

/** The label of a detail field: its `detail.label`, or the spec label. */
export function detailLabel<TRow extends RowData>(
	spec: EntityFieldSpec<TRow, string>,
): ReactNode {
	return spec.detail?.label ?? spec.label;
}

/**
 * Render an auto-collapsing list of detail-panel rows from a spec
 * array. Implements the lcmd-db section pattern: filter to specs
 * whose ``detail.condition(row)`` is truthy, then walk the survivors
 * — a section heading is only emitted when the current spec's
 * ``group`` differs from the previous visible spec's. **A section
 * with no surviving rows disappears entirely**, with no caller-level
 * gating.
 *
 * Specs without a ``detail`` slot are ignored. The shared
 * ``id`` / ``label`` / ``group`` keep this in lockstep with the
 * table column for the same field.
 */
export function DetailSectionList<TRow extends RowData>({
	specs,
	row,
	editing = false,
	className,
	renderRow = defaultRenderRow,
	renderSectionHeading = defaultRenderSectionHeading,
	empty = null,
}: DetailSectionListProps<TRow>) {
	const visibleFields = visibleDetailFields(specs, row, editing);

	if (visibleFields.length === 0) return empty;

	const starts = sectionStarts(visibleFields);
	return (
		<dl
			data-slot="detail-section-list"
			className={cn("@container flex flex-col gap-1", className)}
		>
			{visibleFields.map((spec) => {
				const label = detailLabel(spec);
				const edit = editing ? spec.detail?.edit : undefined;
				const opens = starts.get(spec.id);
				return (
					<Fragment key={spec.id}>
						{opens !== undefined && renderSectionHeading(opens)}
						{renderRow({
							spec,
							label,
							value: edit ? edit(row) : spec.detail?.render(row),
						})}
					</Fragment>
				);
			})}
		</dl>
	);
}

/** The group of each field that opens a section, by field id: a grouped
 *  field whose group differs from the group of the last grouped field before it. */
function sectionStarts(
	fields: ReadonlyArray<{ id: string; group?: string }>,
): ReadonlyMap<string, string> {
	const starts = new Map<string, string>();
	let last: string | undefined;
	for (const field of fields) {
		if (field.group === undefined) continue;
		if (field.group !== last) starts.set(field.id, field.group);
		last = field.group;
	}
	return starts;
}

interface DetailRowArgs<TRow extends RowData> {
	spec: EntityFieldSpec<TRow, string>;
	label: ReactNode;
	value: ReactNode;
}

function defaultRenderRow<TRow extends RowData>({
	spec,
	label,
	value,
}: DetailRowArgs<TRow>) {
	if (spec.detail?.layout === "block") {
		return (
			<div className="flex flex-col gap-1.5 px-3 py-1.5">
				<Text as="dt" size="caption" tone="muted" className="truncate">
					{label}
				</Text>
				<Text as="dd" className="min-w-0">
					{value}
				</Text>
			</div>
		);
	}
	return (
		<div className="flex items-baseline justify-between gap-3 px-3 py-1.5">
			<Text as="dt" size="caption" tone="muted" className="truncate">
				{label}
			</Text>
			<Text as="dd" tabular className="min-w-0 truncate text-right">
				{value}
			</Text>
		</div>
	);
}

function defaultRenderSectionHeading(group: string) {
	return (
		<Heading
			data-slot="detail-section-heading"
			size="label"
			tone="muted"
			className="px-3 pt-3 pb-1"
		>
			{group}
		</Heading>
	);
}

/** Wide label/value row for a full page's "Details" card, against the
 *  compact right-aligned default the detail rail uses. */
export function renderDetailCardRow<TRow extends RowData>({
	spec,
	label,
	value,
}: DetailRowArgs<TRow>) {
	return (
		<DetailCardRow
			label={label}
			value={value}
			block={spec.detail?.layout === "block"}
		/>
	);
}

/** A label on the left of its value, in a 36 px row. The label column is
 *  as wide as the title column of a one-line section, so the values line
 *  up with the summary of a closed group. In a narrow container, and in a
 *  `block` row, the value goes under its label. A `dl` with `@container`
 *  holds it. */
export function DetailCardRow({
	label,
	value,
	block = false,
}: {
	label: ReactNode;
	value: ReactNode;
	block?: boolean;
}) {
	if (block) {
		return (
			<div className="flex flex-col gap-1 py-2">
				<Text as="dt" tone="muted" leading="row">
					{label}
				</Text>
				<Text as="dd" leading="row" className="min-w-0">
					{value}
				</Text>
			</div>
		);
	}
	return (
		<div className="grid grid-cols-1 gap-x-3 gap-y-1 py-2 @sm:grid-cols-[minmax(0,13rem)_minmax(0,1fr)] @sm:items-baseline">
			<Text as="dt" tone="muted" leading="row" className="wrap-break-word">
				{label}
			</Text>
			<Text as="dd" leading="row" className="min-w-0">
				{value}
			</Text>
		</div>
	);
}

export function renderDetailCardSectionHeading(group: ReactNode) {
	return (
		<Heading
			data-slot="detail-section-heading"
			size="label"
			tone="muted"
			className="pt-4 pb-1"
		>
			{group}
		</Heading>
	);
}

/** Every column header carries the sort, pin, and hide menu. A rich
 *  title, such as a metric name with its unit, goes in `table.header`. */
function renderHeader<TRow extends RowData>(
	spec: EntityFieldSpec<TRow, string>,
): DataTableColumnDef<TRow>["header"] {
	const title = spec.table?.header ?? spec.label;
	return ({ column }) => (
		<DataTableColumnHeader
			column={column}
			align={spec.table?.align ?? "left"}
			title={title}
			ariaLabel={spec.label}
			info={spec.table?.headerInfo}
		/>
	);
}
