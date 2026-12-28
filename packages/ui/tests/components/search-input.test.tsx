import { SearchInput } from "@geonosis/ui/components/search-input";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { describe, expect, it } from "vitest";

function Search() {
	const [query, setQuery] = useState("dupont");
	return (
		<SearchInput aria-label="Issues" value={query} onValueChange={setQuery} />
	);
}

describe("<SearchInput>", () => {
	it("moves the focus to the field when the keyboard clears it", async () => {
		const user = userEvent.setup();
		render(<Search />);
		const field = screen.getByRole("searchbox", { name: "Issues" });
		await user.tab();
		await user.tab();
		expect(screen.getByRole("button", { name: "Clear search" })).toHaveFocus();

		await user.keyboard("{Enter}");

		expect(field).toHaveValue("");
		expect(field).toHaveFocus();
	});
});
