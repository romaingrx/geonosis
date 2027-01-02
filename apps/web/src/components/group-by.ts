import type { DataListGroup } from "@geonosis/ui/data-table";

interface GroupBy<TRecord, TValue extends string> {
	/** Each value, in the order of the groups. */
	values: ReadonlyArray<TValue>;
	valueOf: (record: TRecord) => TValue;
	header: (value: TValue) => Pick<DataListGroup<TRecord>, "title" | "icon">;
	/** Not every record is loaded, so no group knows how many it has. */
	hasMore: boolean;
}

/** The groups of an `EntityList` whose records have one of a few values. A value
 *  without a record has no group. */
export function groupBy<TRecord, TValue extends string>({
	values,
	valueOf,
	header,
	hasMore,
}: GroupBy<TRecord, TValue>) {
	return (records: ReadonlyArray<TRecord>): DataListGroup<TRecord>[] =>
		values.flatMap((value) => {
			const rows = records.filter((record) => valueOf(record) === value);
			return rows.length === 0
				? []
				: [
						{
							...header(value),
							id: value,
							rows,
							count: hasMore ? undefined : rows.length,
						},
					];
		});
}
