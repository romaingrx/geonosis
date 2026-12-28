import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { EntityListRows } from "../src/components/entity-list-row";
import { RecordRow } from "../src/components/record-row";

function renderRow(onEdit = vi.fn()) {
	render(
		<EntityListRows>
			<RecordRow
				label="Details of Luc Dupont"
				summary={<a href="/contacts/1">Luc Dupont</a>}
				actions={
					<button type="button" onClick={onEdit}>
						Edit party
					</button>
				}
			>
				<p>Own side</p>
			</RecordRow>
		</EntityListRows>,
	);
	return { onEdit };
}

describe("RecordRow", () => {
	it("shows its details only after the trigger opens it", async () => {
		const user = userEvent.setup();
		renderRow();
		expect(screen.queryByText("Own side")).not.toBeInTheDocument();

		const trigger = screen.getByRole("button", {
			name: "Details of Luc Dupont",
		});
		await user.click(trigger);

		expect(screen.getByText("Own side")).toBeInTheDocument();
		expect(trigger).toHaveAttribute("aria-expanded", "true");
	});

	it("keeps the link and the actions of the line apart from the trigger", async () => {
		const user = userEvent.setup();
		const { onEdit } = renderRow();

		expect(screen.getByRole("link", { name: "Luc Dupont" })).toHaveAttribute(
			"href",
			"/contacts/1",
		);
		await user.click(screen.getByRole("button", { name: "Edit party" }));

		expect(onEdit).toHaveBeenCalledOnce();
		expect(screen.queryByText("Own side")).not.toBeInTheDocument();
	});
});
