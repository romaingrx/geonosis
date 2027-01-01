import { EditRegion } from "@geonosis/ui/components/edit-region";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

function setup() {
	const onEdit = vi.fn<() => void>();
	render(
		<EditRegion onEdit={onEdit}>
			<p>Some words</p>
			<a href="#there">The plan</a>
		</EditRegion>,
	);
	return { onEdit, user: userEvent.setup() };
}

describe("EditRegion", () => {
	it("starts an edit on a click on the text", async () => {
		const { onEdit, user } = setup();
		await user.click(screen.getByText("Some words"));
		expect(onEdit).toHaveBeenCalledOnce();
	});

	it("leaves a link alone", async () => {
		const { onEdit, user } = setup();
		await user.click(screen.getByRole("link"));
		expect(onEdit).not.toHaveBeenCalled();
	});

	it("leaves a person who selects words alone", async () => {
		const { onEdit, user } = setup();
		const text = screen.getByText("Some words");
		await user.pointer([
			{ keys: "[MouseLeft>]", target: text, offset: 0 },
			{ target: text, offset: 4 },
			{ keys: "[/MouseLeft]" },
		]);
		expect(window.getSelection()?.toString()).toBe("Some");
		expect(onEdit).not.toHaveBeenCalled();
	});
});
