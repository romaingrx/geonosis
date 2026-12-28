import type { RowData } from "@tanstack/react-table";
import { Fragment } from "react";
import {
	EntityListRow,
	EntityListRowDetail,
	EntityListRowLeading,
	EntityListRowPrimary,
	EntityListRowTitle,
} from "../../components/entity-list-row";
import { textVariants } from "../../lib/typography";
import { cn } from "../../lib/utils";
import { NoValue } from "../../value/no-value";
import { useHighlightItem } from "../highlight";
import {
	type DataListRowProps,
	type FieldRowProps,
	listRowLink,
} from "./data-list-row";
import type { ListFieldDef } from "./field-spec";

/** One row of a list on a phone. */
export function PhoneRow<TData extends RowData>({
	row,
	fields,
	rowLink,
	highlight,
	onPointerMove,
	actions,
}: DataListRowProps<TData>) {
	const itemProps = useHighlightItem(highlight, row.id, onPointerMove);
	return (
		<PhoneFieldRow
			record={row.original}
			fields={fields}
			size="phone"
			render={listRowLink(rowLink, row.original)}
			itemProps={itemProps}
			actions={actions}
		/>
	);
}

/**
 * One record as a row of lines, built from the `list` slots of `fields`.
 * The first line holds the leading glyph, the title, and the values after
 * it. The `detail` has its own line under the title. The last line holds
 * the identifier and the `meta` values that are not empty. It wraps when
 * they do not fit, so the row ignores `hideBelow`.
 */
export function PhoneFieldRow<TData>({
	record,
	fields,
	size,
	render,
	itemProps,
	actions,
}: FieldRowProps<TData>) {
	const values = (places: ReadonlyArray<ListFieldDef<TData>["place"]>) =>
		fields.flatMap((field) => {
			if (!places.includes(field.list.place)) return [];
			const value = field.list.render(record);
			return value == null ? [] : [{ id: field.id, value }];
		});
	const leading = values(["leading"]);
	const facts = values(["id", "meta"]);
	return (
		<EntityListRow
			size={size}
			render={render}
			itemProps={itemProps}
			actions={actions}
		>
			{leading.length > 0 && (
				<EntityListRowLeading className="min-w-5 gap-1">
					{leading.map(({ id, value }) => (
						<Fragment key={id}>{value}</Fragment>
					))}
				</EntityListRowLeading>
			)}
			<span className="flex min-w-0 flex-1 flex-col gap-0.5">
				<EntityListRowPrimary>
					{fields
						.filter((field) => field.list.place === "title")
						.map((field) => (
							<EntityListRowTitle key={field.id}>
								{field.list.render(record) ?? <NoValue />}
							</EntityListRowTitle>
						))}
					{values(["after-title"]).map(({ id, value }) => (
						<span key={id} className="shrink-0">
							{value}
						</span>
					))}
				</EntityListRowPrimary>
				{values(["detail"]).map(({ id, value }) => (
					<EntityListRowDetail key={id}>{value}</EntityListRowDetail>
				))}
				{/* The facts wrap, so none is cut. A dot stays with the fact
				    before it, so no line starts with one. */}
				{facts.length > 0 && (
					<span
						data-slot="phone-row-facts"
						className={cn(
							textVariants({ size: "caption", tone: "muted" }),
							"flex min-w-0 flex-wrap items-center gap-x-1.5 whitespace-nowrap",
						)}
					>
						{facts.map(({ id, value }, index) => (
							<span key={id} className="flex min-w-0 items-center gap-1.5">
								{value}
								{index < facts.length - 1 && <span aria-hidden="true">·</span>}
							</span>
						))}
					</span>
				)}
			</span>
		</EntityListRow>
	);
}
