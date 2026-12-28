import {
	AlertDialog,
	AlertDialogCancel,
	AlertDialogContent,
	AlertDialogTitle,
} from "@geonosis/ui/alert-dialog";
import { AppSheet } from "@geonosis/ui/components/app-sheet";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { type ReactNode, useState } from "react";
import { describe, expect, it } from "vitest";

function AlertOverlay({
	open,
	onOpenChange,
}: {
	open: boolean;
	onOpenChange: (open: boolean) => void;
}) {
	return (
		<AlertDialog open={open} onOpenChange={onOpenChange}>
			<AlertDialogContent>
				<AlertDialogTitle>Delete?</AlertDialogTitle>
				<AlertDialogCancel>Cancel</AlertDialogCancel>
			</AlertDialogContent>
		</AlertDialog>
	);
}

function SheetOverlay({
	open,
	onOpenChange,
}: {
	open: boolean;
	onOpenChange: (open: boolean) => void;
}) {
	return (
		<AppSheet
			open={open}
			onOpenChange={onOpenChange}
			heading={{ title: "Shortcuts" }}
		/>
	);
}

describe("overlay focus return", () => {
	it.each([
		{ overlay: "alert dialog", Overlay: AlertOverlay },
		{ overlay: "app sheet", Overlay: SheetOverlay },
	])(
		"gives focus back to the element focused when the $overlay opened",
		async ({ Overlay }) => {
			// A shortcut opens the overlay, so it has no trigger.
			// oxlint-disable-next-line unicorn/consistent-function-scoping -- `Page` renders the `Overlay` of the case; the rule does not see a JSX reference.
			function Page(): ReactNode {
				const [open, setOpen] = useState(false);
				return (
					<>
						<button type="button" onKeyDown={() => setOpen(true)}>
							Row
						</button>
						<Overlay open={open} onOpenChange={setOpen} />
					</>
				);
			}
			render(<Page />);
			const user = userEvent.setup();
			const row = screen.getByRole("button", { name: "Row" });
			row.focus();

			await user.keyboard("e");
			await waitFor(() => expect(row).not.toHaveFocus());

			await user.keyboard("{Escape}");
			await waitFor(() => expect(row).toHaveFocus());
		},
	);
});
