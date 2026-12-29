/**
 * Helpers for scoping Testing Library queries to a `<DataTable>` rendered
 * in the DOM. Tests read rows by stable id instead of matching
 * `textContent` against the whole table — a typo in `data-row-id` or a
 * renamed column breaks a focused assertion rather than silently mutating
 * a `.includes()` check.
 *
 * Usage:
 *
 *     import { dataTable, getRow } from "@geonosis/ui/testing";
 *
 *     expect(dataTable().queryByText("Queued")).not.toBeInTheDocument();
 *     expect(within(getRow("act-b")).getByText("Failed")).toBeInTheDocument();
 */

import {
	type BoundFunctions,
	type queries,
	within,
} from "@testing-library/react";

function assertElement(el: Element | null, message: string): HTMLElement {
	if (!(el instanceof HTMLElement)) {
		throw new TypeError(message);
	}
	return el;
}

/** Root `<DataTable>` element. Throws if none is rendered. */
export function getDataTable(): HTMLElement {
	return assertElement(
		document.querySelector("[data-slot=data-table]"),
		"No <DataTable> found in the document (missing `data-slot=data-table`).",
	);
}

/** `within(getDataTable())` — scopes every subsequent query to the table. */
export function dataTable(): BoundFunctions<typeof queries> {
	return within(getDataTable());
}

/**
 * The row whose `data-row-id` matches `id`. Throws if no such row is
 * rendered — use `queryRow` when absence is the assertion.
 */
export function getRow(id: string): HTMLElement {
	return assertElement(
		document.querySelector(`[data-row-id="${CSS.escape(id)}"]`),
		`No row with data-row-id="${id}" found in the document.`,
	);
}

/** The first link of the row whose `data-row-id` matches `id`. */
export function rowLink(id: string): HTMLElement {
	const [link] = within(getRow(id)).getAllByRole("link");
	if (!link) throw new Error(`Row ${id} renders no link.`);
	return link;
}

/** The row whose `data-row-id` matches `id`, or `null` if not rendered. */
export function queryRow(id: string): HTMLElement | null {
	return document.querySelector<HTMLElement>(
		`[data-row-id="${CSS.escape(id)}"]`,
	);
}
