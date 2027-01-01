import { screen } from "@testing-library/react";

/** One of the key facts under the title, with its hint. */
export async function findFact(label: string) {
	const term = await screen.findByText(label, { selector: "dt" });
	if (!term.parentElement) throw new Error(`${label} stands alone`);
	return term.parentElement;
}
