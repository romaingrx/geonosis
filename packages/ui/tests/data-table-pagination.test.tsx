import {
	DataTablePagination,
	dataTableFeatures,
} from "@geonosis/ui/data-table";
import { type PaginationState, useTable } from "@tanstack/react-table";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { describe, expect, it } from "vitest";

function Probe({ page, total }: { page: number; total: number | undefined }) {
	const [pagination, setPagination] = useState<PaginationState>({
		pageIndex: page - 1,
		pageSize: 25,
	});
	const table = useTable<typeof dataTableFeatures, { id: string }>({
		features: dataTableFeatures,
		data: [],
		columns: [],
		rowCount: total,
		manualPagination: true,
		state: { pagination },
		onPaginationChange: setPagination,
	});
	return (
		<>
			<output>{`page ${String(pagination.pageIndex + 1)}`}</output>
			<DataTablePagination table={table} resourceLabel="runs" />
		</>
	);
}

const previous = () => screen.getByRole("button", { name: "Previous page" });
const next = () => screen.getByRole("button", { name: "Next page" });

describe("DataTablePagination", () => {
	it("steps one page in each direction, and stops at both ends", async () => {
		const user = userEvent.setup();
		render(<Probe page={1} total={60} />);
		expect(screen.getByText("1–25 of 60 runs")).toBeInTheDocument();
		expect(previous()).toBeDisabled();

		await user.click(next());
		await user.click(next());
		expect(screen.getByText("51–60 of 60 runs")).toBeInTheDocument();
		expect(next()).toBeDisabled();

		await user.click(previous());
		expect(screen.getByText("26–50 of 60 runs")).toBeInTheDocument();
	});

	it.each([
		{ page: 1, total: 0 },
		{ page: 1, total: 25 },
		{ page: 3, total: undefined },
	])("shows no bar on page $page of $total rows", ({ page, total }) => {
		render(<Probe page={page} total={total} />);

		expect(screen.queryByRole("button")).toBeNull();
	});

	it.each([
		{ page: 3, total: 50, last: 2 },
		{ page: 9, total: 50, last: 2 },
		{ page: 2, total: 20, last: 1 },
		{ page: 4, total: 0, last: 1 },
	])(
		"goes back to the last page from page $page of $total rows",
		async ({ page, total, last }) => {
			const user = userEvent.setup();
			render(<Probe page={page} total={total} />);
			expect(
				screen.getByText(
					`Page ${String(page)} is empty (${String(total)} runs)`,
				),
			).toBeInTheDocument();
			expect(next()).toBeDisabled();

			await user.click(previous());

			expect(screen.getByRole("status")).toHaveTextContent(
				`page ${String(last)}`,
			);
		},
	);
});
