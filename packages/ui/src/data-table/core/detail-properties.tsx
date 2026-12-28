import type { RowData } from "@tanstack/react-table";
import type { ReactNode } from "react";
import { PropertyChip, PropertyChips } from "../../components/property";
import { ShowMoreFieldsButton, useShowMore } from "../../components/show-more";
import { Text } from "../../components/text";
import { Section } from "../../patterns/section";
import { splitOnDemand } from "./detail-grid";
import { detailLabel, type EntityFieldSpec } from "./field-spec";

export interface DetailPropertiesProps<TRow extends RowData> {
	title: ReactNode;
	specs: ReadonlyArray<EntityFieldSpec<TRow, string>>;
	row: TRow;
	/** A control at the end of the title row, such as an edit button. */
	action?: ReactNode;
}

/**
 * The detail fields of a record as a group of properties in the sidebar of
 * a `DetailBody`: a label and a value on each row. A `block` field, such as
 * a long text, shows its label over its value, after the rows. A field that
 * its `condition` hides does not show. An `onDemand` field shows only after
 * "Show more", also when every field is on demand. Without a field the
 * group does not show.
 */
export function DetailProperties<TRow extends RowData>({
	title,
	specs,
	row,
	action,
}: DetailPropertiesProps<TRow>) {
	const { firsts, later } = splitOnDemand(specs, row);
	const { shown, hidden, expanded, toggle } = useShowMore(
		[...firsts, ...later],
		firsts.length,
	);
	if (firsts.length + later.length === 0) return null;
	const rows = shown.filter((spec) => spec.detail?.layout !== "block");
	const blocks = shown.filter((spec) => spec.detail?.layout === "block");
	return (
		<Section
			data-slot="detail-properties"
			size="label"
			tone="muted"
			title={title}
			action={action}
		>
			<div className="flex flex-col gap-2">
				{rows.length > 0 ? (
					<PropertyChips>
						{rows.map((spec) => (
							<PropertyChip key={spec.id} label={spec.label}>
								{spec.detail?.render(row)}
							</PropertyChip>
						))}
					</PropertyChips>
				) : null}
				{blocks.length > 0 ? (
					<dl className="flex flex-col gap-2">
						{blocks.map((spec) => (
							<DetailField key={spec.id} spec={spec} row={row} />
						))}
					</dl>
				) : null}
				<ShowMoreFieldsButton
					hidden={hidden}
					expanded={expanded}
					onToggle={toggle}
				/>
			</div>
		</Section>
	);
}

/** One field of a detail list: a small label over its value. A `dl` holds
 *  it. */
function DetailField<TRow extends RowData>({
	spec,
	row,
}: {
	spec: EntityFieldSpec<TRow, string>;
	row: TRow;
}) {
	return (
		<div className="flex min-w-0 flex-col gap-1">
			<Text as="dt" size="caption" tone="muted">
				{detailLabel(spec)}
			</Text>
			<Text as="dd" className="min-w-0">
				{spec.detail?.render(row)}
			</Text>
		</div>
	);
}
