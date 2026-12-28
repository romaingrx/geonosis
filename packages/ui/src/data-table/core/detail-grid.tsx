import type { RowData } from "@tanstack/react-table";
import type { ReactNode } from "react";
import { ShowMoreFieldsButton, useShowMore } from "../../components/show-more";
import {
	FoldSection,
	Section,
	type SectionSize,
	type StoredFold,
} from "../../patterns/section";
import {
	DetailCardRow,
	detailLabel,
	type EntityFieldSpec,
	visibleDetailFields,
} from "./field-spec";

export interface DetailGridProps<TRow extends RowData> {
	/** Omit it only when the grid is the first block under the property
	 *  chips. After another section, the title separates the two. */
	title?: ReactNode;
	/** `group` titles a grid inside a section. */
	size?: SectionSize;
	specs: ReadonlyArray<EntityFieldSpec<TRow, string>>;
	row: TRow;
	className?: string;
}

/**
 * A section of the details of a record: one field to a line, its label on
 * the left of its value. A field that its `condition` hides does not show,
 * and without a field the section does not show. An `onDemand` field
 * shows only after "Show more", after the other fields, so that these do
 * not move. When every field is on demand, all of them show.
 */
export function DetailGrid<TRow extends RowData>({
	title,
	size,
	specs,
	row,
	className,
}: DetailGridProps<TRow>) {
	if (visibleDetailFields(specs, row).length === 0) return null;
	if (title === undefined) {
		return (
			<div data-slot="detail-grid" className={className}>
				<DetailRows specs={specs} row={row} />
			</div>
		);
	}
	return (
		<Section
			data-slot="detail-grid"
			title={title}
			size={size}
			className={className}
		>
			<DetailRows specs={specs} row={row} />
		</Section>
	);
}

function DetailRows<TRow extends RowData>({
	specs,
	row,
}: {
	specs: ReadonlyArray<EntityFieldSpec<TRow, string>>;
	row: TRow;
}) {
	const { firsts, later } = splitOnDemand(specs, row);
	const { shown, hidden, expanded, toggle } = useShowMore(
		[...firsts, ...later],
		firsts.length === 0 ? later.length : firsts.length,
	);
	return (
		<div className="flex flex-col gap-2">
			<dl className="@container flex flex-col">
				{shown.map((spec) => (
					<DetailCardRow
						key={spec.id}
						label={detailLabel(spec)}
						value={spec.detail?.render(row)}
						block={spec.detail?.layout === "block"}
					/>
				))}
			</dl>
			<ShowMoreFieldsButton
				hidden={hidden}
				expanded={expanded}
				onToggle={toggle}
			/>
		</div>
	);
}

function isOnDemand<TRow extends RowData>(
	spec: EntityFieldSpec<TRow, string>,
	row: TRow,
): boolean {
	const onDemand = spec.detail?.onDemand ?? false;
	return typeof onDemand === "function" ? onDemand(row) : onDemand;
}

/** The visible detail fields of *row*: the fields that show at once,
 *  and the `onDemand` fields that wait for "Show more". */
export function splitOnDemand<TRow extends RowData>(
	specs: ReadonlyArray<EntityFieldSpec<TRow, string>>,
	row: TRow,
): {
	firsts: Array<EntityFieldSpec<TRow, string>>;
	later: Array<EntityFieldSpec<TRow, string>>;
} {
	const firsts: Array<EntityFieldSpec<TRow, string>> = [];
	const later: Array<EntityFieldSpec<TRow, string>> = [];
	for (const spec of visibleDetailFields(specs, row)) {
		(isOnDemand(spec, row) ? later : firsts).push(spec);
	}
	return { firsts, later };
}

export interface DetailGridGroupsProps<TRow extends RowData> {
	/** Each spec with a `detail` slot must name its `group`. */
	specs: ReadonlyArray<EntityFieldSpec<TRow, string>>;
	row: TRow;
	/** The kept open state of each group, by the id of the first field of
	 *  the group. Without it, each visit starts from the defaults. */
	fold?: (key: string) => StoredFold;
}

/**
 * One section for each group of the specs, in the order of the specs. A
 * group opens and closes from its heading row. A group with a visible
 * `summary` field starts closed, and its closed row shows the summary
 * values.
 */
export function DetailGridGroups<TRow extends RowData>({
	specs,
	row,
	fold,
}: DetailGridGroupsProps<TRow>) {
	const groups = new Map<
		string,
		{ key: string; fields: Array<EntityFieldSpec<TRow, string>> }
	>();
	for (const spec of specs) {
		if (!spec.detail) continue;
		if (spec.group === undefined) {
			throw new Error(`The detail field "${spec.id}" has no group.`);
		}
		const group = groups.get(spec.group);
		if (group) group.fields.push(spec);
		else groups.set(spec.group, { key: spec.id, fields: [spec] });
	}
	return [...groups].map(([group, { key, fields }]) => (
		<DetailGroup
			key={key}
			title={group}
			specs={fields}
			row={row}
			stored={fold?.(key)}
		/>
	));
}

function DetailGroup<TRow extends RowData>({
	title,
	specs,
	row,
	stored,
}: {
	title: string;
	specs: ReadonlyArray<EntityFieldSpec<TRow, string>>;
	row: TRow;
	stored: StoredFold | undefined;
}) {
	const visible = visibleDetailFields(specs, row);
	if (visible.length === 0) return null;
	const summary = visible.filter((spec) => spec.detail?.summary);
	return (
		<FoldSection
			data-slot="detail-grid"
			title={title}
			defaultOpen={summary.length === 0}
			stored={stored}
			summary={
				summary.length > 0
					? summary.map((spec) => (
							<span key={spec.id} className="truncate">
								{summaryOf(spec, row)}
							</span>
						))
					: undefined
			}
		>
			<DetailRows specs={specs} row={row} />
		</FoldSection>
	);
}

function summaryOf<TRow extends RowData>(
	spec: EntityFieldSpec<TRow, string>,
	row: TRow,
): ReactNode {
	const summary = spec.detail?.summary;
	return typeof summary === "function"
		? summary(row)
		: spec.detail?.render(row);
}
