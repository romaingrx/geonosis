import {
	DropdownMenu,
	DropdownMenuCheckboxItem,
	DropdownMenuContent,
	DropdownMenuRadioGroup,
	DropdownMenuRadioItem,
	DropdownMenuTrigger,
} from "@geonosis/ui/dropdown-menu";
import { expectNoAxeViolations } from "@geonosis/ui/testing/axe";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";

async function openMenu() {
	const user = userEvent.setup();
	await user.click(screen.getByRole("button", { name: "Open" }));
	await screen.findByRole("menu");
	return user;
}

describe("DropdownMenu", () => {
	it("has no axe violations while it is open", async () => {
		const { container } = render(
			<DropdownMenu>
				<DropdownMenuTrigger>Open</DropdownMenuTrigger>
				<DropdownMenuContent>
					<DropdownMenuCheckboxItem checked>Reviewer</DropdownMenuCheckboxItem>
					<DropdownMenuRadioGroup value="light">
						<DropdownMenuRadioItem value="light">Light</DropdownMenuRadioItem>
						<DropdownMenuRadioItem value="dark">Dark</DropdownMenuRadioItem>
					</DropdownMenuRadioGroup>
				</DropdownMenuContent>
			</DropdownMenu>,
		);
		await openMenu();

		await expectNoAxeViolations(container);
		await expectNoAxeViolations(screen.getByRole("menu"));
	});

	it("closes when a checkbox item is clicked", async () => {
		render(
			<DropdownMenu>
				<DropdownMenuTrigger>Open</DropdownMenuTrigger>
				<DropdownMenuContent>
					<DropdownMenuCheckboxItem checked={false}>
						Dark
					</DropdownMenuCheckboxItem>
				</DropdownMenuContent>
			</DropdownMenu>,
		);
		const user = await openMenu();

		await user.click(screen.getByRole("menuitemcheckbox", { name: "Dark" }));

		await waitFor(() => expect(screen.queryByRole("menu")).toBeNull());
	});

	it("closes when a radio item is clicked", async () => {
		render(
			<DropdownMenu>
				<DropdownMenuTrigger>Open</DropdownMenuTrigger>
				<DropdownMenuContent>
					<DropdownMenuRadioGroup value="light">
						<DropdownMenuRadioItem value="light">Light</DropdownMenuRadioItem>
						<DropdownMenuRadioItem value="dark">Dark</DropdownMenuRadioItem>
					</DropdownMenuRadioGroup>
				</DropdownMenuContent>
			</DropdownMenu>,
		);
		const user = await openMenu();

		await user.click(screen.getByRole("menuitemradio", { name: "Dark" }));

		await waitFor(() => expect(screen.queryByRole("menu")).toBeNull());
	});

	it("stays open after a click on a checkbox item with closeOnClick={false}", async () => {
		render(
			<DropdownMenu>
				<DropdownMenuTrigger>Open</DropdownMenuTrigger>
				<DropdownMenuContent>
					<DropdownMenuCheckboxItem checked={false} closeOnClick={false}>
						Reviewer
					</DropdownMenuCheckboxItem>
				</DropdownMenuContent>
			</DropdownMenu>,
		);
		const user = await openMenu();

		await user.click(
			screen.getByRole("menuitemcheckbox", { name: "Reviewer" }),
		);

		expect(screen.getByRole("menu")).toBeInTheDocument();
	});
});
