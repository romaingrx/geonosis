import { WindowDialog } from "@geonosis/ui/patterns/window-dialog";
import { expectNoAxeViolations } from "@geonosis/ui/testing/axe";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it, vi } from "vitest";

it("holds its parts, and closes with Escape", async () => {
	const onClose = vi.fn<() => void>();
	render(
		<WindowDialog
			title="History"
			aside={<a href="/versions/1">Version 1</a>}
			bar={<button type="button">Next change</button>}
			onClose={onClose}
		>
			<p>The words</p>
		</WindowDialog>,
	);
	expect(await screen.findByRole("dialog", { name: "History" })).toBeVisible();
	expect(screen.getByText("The words")).toBeVisible();
	expect(screen.getByRole("link", { name: "Version 1" })).toBeVisible();
	expect(screen.getByRole("button", { name: "Next change" })).toBeVisible();
	await expectNoAxeViolations(document.body);
	await userEvent.keyboard("{Escape}");
	expect(onClose).toHaveBeenCalledOnce();
});
