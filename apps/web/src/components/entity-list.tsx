import type { Scope } from "@geonosis/ui/commands";
import {
	DataList,
	type DataListRows,
	type EntityFieldSpec,
	type RowData,
	useRecordTable,
} from "@geonosis/ui/data-table";
import {
	Link,
	type LinkProps,
	useNavigate,
	useRouter,
} from "@tanstack/react-router";
import type { ReactNode } from "react";
import type { ListContexts } from "../commands/catalog";
import { useListHighlight } from "../commands/list-highlights";
import { useListCommands } from "../commands/use-list-commands";

interface EntityListProps<TRecord extends RowData> {
	/** Its own for each list. The highlighted row stays under it. */
	scope: Scope<ListContexts>;
	records: ReadonlyArray<TRecord>;
	specs: ReadonlyArray<EntityFieldSpec<TRecord>>;
	/** The groups, or the name of a list without groups. */
	rows: DataListRows<TRecord>;
	rowTitle: (record: TRecord) => string;
	/** The page that a row opens. */
	rowLink: (record: TRecord) => Pick<LinkProps, "to" | "params" | "search">;
	/** One of the sections of a page, which the arrow keys scroll. */
	isSection?: boolean;
	/** In the place of a list without records. */
	empty: ReactNode;
}

/** Records as rows. The pointer and the keys open the page of each. */
export function EntityList<TRecord extends RowData & { id: string }>({
	scope,
	records,
	specs,
	rows,
	rowTitle,
	rowLink,
	isSection = false,
	empty,
}: EntityListProps<TRecord>) {
	const navigate = useNavigate();
	const router = useRouter();
	const linkOf = (id: string) => {
		const record = records.find((one) => one.id === id);
		return record && rowLink(record);
	};
	const cursor = useListHighlight(scope, (id) => {
		const link = linkOf(id);
		return link && router.buildLocation(link).pathname;
	});
	useListCommands(scope, {
		hasRows: records.length > 0,
		isSection,
		cursor,
		open: (id) => {
			const link = linkOf(id);
			if (link) void navigate(link);
		},
	});
	const table = useRecordTable<TRecord>({ specs, records, rowTitle });
	return (
		<DataList
			{...rows}
			table={table}
			highlight={cursor}
			rowLink={(record, props) => <Link {...rowLink(record)} {...props} />}
			empty={empty}
		/>
	);
}
