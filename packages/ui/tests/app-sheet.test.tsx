/**
 * Beyond layout, the load-bearing behaviour is open-focus: Base UI would
 * autofocus the header's close button (chrome), so AppSheet redirects to
 * content — a search panel lands ready to type, a form on its first field.
 */

import {
	AlertDialog,
	AlertDialogContent,
	AlertDialogTitle,
} from "@geonosis/ui/alert-dialog";
import { AppSheet } from "@geonosis/ui/components/app-sheet";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuTrigger,
} from "@geonosis/ui/dropdown-menu";
import { expectNoAxeViolations } from "@geonosis/ui/testing/axe";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { scrimSlots } from "./fixtures/overlays";

const HEADING = { title: "Panel", description: "What this panel is for" };

describe("AppSheet", () => {
	afterEach(() => {
		vi.restoreAllMocks();
	});

	it("has no axe violations while it is open", async () => {
		render(
			<AppSheet
				open
				onOpenChange={() => {}}
				heading={HEADING}
				toolbar={<input aria-label="search" />}
				footer={<button type="button">Save</button>}
				widenable
			>
				<button type="button">Body action</button>
			</AppSheet>,
		);

		await expectNoAxeViolations(await screen.findByRole("dialog"));
	});

	it("focuses the toolbar's first control on open, not the close button", async () => {
		render(
			<AppSheet
				open
				onOpenChange={() => {}}
				heading={HEADING}
				toolbar={<input aria-label="search" />}
			>
				<button type="button">Body action</button>
			</AppSheet>,
		);

		await waitFor(() => {
			expect(screen.getByLabelText("search")).toHaveFocus();
		});
	});

	it("falls back to the body's first control when there is no toolbar", async () => {
		render(
			<AppSheet open onOpenChange={() => {}} heading={HEADING}>
				<input aria-label="first field" />
				<input aria-label="second field" />
			</AppSheet>,
		);

		await waitFor(() => {
			expect(screen.getByLabelText("first field")).toHaveFocus();
		});
	});

	it("focuses the sheet, not a field, on a touch screen", async () => {
		const matchMedia = window.matchMedia.bind(window);
		vi.spyOn(window, "matchMedia").mockImplementation((query) =>
			Object.defineProperty(matchMedia(query), "matches", {
				value: query === "(pointer: coarse)",
			}),
		);
		render(
			<AppSheet open onOpenChange={() => {}} heading={HEADING}>
				<input aria-label="first field" />
			</AppSheet>,
		);

		await waitFor(() => {
			expect(screen.getByRole("dialog", { name: "Panel" })).toHaveFocus();
		});
		expect(screen.getByLabelText("first field")).not.toHaveFocus();
	});

	it("skips a tooltip trigger, which would eat the first Escape", async () => {
		render(
			<AppSheet open onOpenChange={() => {}} heading={HEADING}>
				<button type="button" data-slot="tooltip-trigger">
					Row actions
				</button>
				<input aria-label="field" />
			</AppSheet>,
		);

		await waitFor(() => {
			expect(screen.getByLabelText("field")).toHaveFocus();
		});
	});

	it("keeps the close button rendered — it is skipped for autofocus, not removed", () => {
		render(
			<AppSheet open onOpenChange={() => {}} heading={HEADING}>
				<input aria-label="field" />
			</AppSheet>,
		);

		expect(screen.getByRole("button", { name: /close/i })).toBeInTheDocument();
	});

	it("renders the description sr-only unless showDescription is set", () => {
		const { rerender } = render(
			<AppSheet open onOpenChange={() => {}} heading={HEADING}>
				<div />
			</AppSheet>,
		);
		expect(screen.getByText(HEADING.description)).toHaveClass("sr-only");

		rerender(
			<AppSheet
				open
				onOpenChange={() => {}}
				heading={{ ...HEADING, showDescription: true }}
			>
				<div />
			</AppSheet>,
		);
		expect(screen.getByText(HEADING.description)).not.toHaveClass("sr-only");
	});

	it("renders a pinned footer band when provided", () => {
		render(
			<AppSheet
				open
				onOpenChange={() => {}}
				heading={HEADING}
				footer={<button type="button">Save</button>}
			>
				<div />
			</AppSheet>,
		);

		expect(screen.getByRole("button", { name: "Save" })).toBeInTheDocument();
	});

	it("keeps one scrim and dims itself under an alert dialog that opens inside it", async () => {
		render(
			<AppSheet open onOpenChange={() => {}} heading={HEADING}>
				<AlertDialog open>
					<AlertDialogContent>
						<AlertDialogTitle>Delete?</AlertDialogTitle>
					</AlertDialogContent>
				</AlertDialog>
			</AppSheet>,
		);

		await screen.findByRole("alertdialog", { name: "Delete?" });
		await waitFor(() =>
			expect(
				document.querySelector('[data-slot="sheet-content"]'),
			).toHaveAttribute("data-covered", "alert-dialog"),
		);
		expect(scrimSlots()).toEqual(["sheet-overlay"]);
	});

	it("names a sheet that opens over it, so it staggers behind that sheet", async () => {
		render(
			<AppSheet open onOpenChange={() => {}} heading={HEADING}>
				<AppSheet
					open
					onOpenChange={() => {}}
					heading={{ ...HEADING, title: "Contact" }}
				/>
			</AppSheet>,
		);

		const top = await screen.findByRole("dialog", { name: "Contact" });
		// The modal sheet above hides the sheet under it from the accessibility
		// tree, so the query cannot use its name.
		const under = screen
			.getByText("Panel")
			.closest('[data-slot="sheet-content"]');
		await waitFor(() => expect(under).toHaveAttribute("data-covered", "sheet"));
		expect(top).not.toHaveAttribute("data-covered");
		expect(scrimSlots()).toEqual(["sheet-overlay"]);
	});

	it("stays open on a press outside a menu inside it", async () => {
		const user = userEvent.setup();
		const onOpenChange = vi.fn();
		render(
			<AppSheet open onOpenChange={onOpenChange} heading={HEADING}>
				<DropdownMenu>
					<DropdownMenuTrigger>Actions</DropdownMenuTrigger>
					<DropdownMenuContent>
						<DropdownMenuItem>Delete</DropdownMenuItem>
					</DropdownMenuContent>
				</DropdownMenu>
			</AppSheet>,
		);
		await user.click(screen.getByRole("button", { name: "Actions" }));

		// jsdom has no hit testing. In a browser, the backdrop of the modal
		// menu covers the scrim of the sheet and gets the press.
		const backdrop = (await screen.findByRole("menu"))
			.closest("[data-base-ui-portal]")
			?.querySelector(":scope > [role=presentation]");
		if (!backdrop) throw new Error("The menu has no backdrop.");
		await user.click(backdrop);

		await waitFor(() => expect(screen.queryByRole("menu")).toBeNull());
		expect(onOpenChange).not.toHaveBeenCalled();
	});

	it("widens the sheet and returns it to its width", async () => {
		const user = userEvent.setup();
		render(
			<AppSheet
				open
				onOpenChange={() => {}}
				heading={HEADING}
				className="sm:max-w-lg"
				widenable
			>
				<p>Body</p>
			</AppSheet>,
		);
		const sheet = await screen.findByRole("dialog");
		expect(sheet).toHaveClass("sm:max-w-lg");

		const toggle = screen.getByRole("button", { name: "Wide panel" });
		expect(toggle).toHaveAttribute("aria-pressed", "false");

		await user.click(toggle);

		expect(sheet).toHaveClass("sm:max-w-3xl");
		expect(sheet).not.toHaveClass("sm:max-w-lg");
		expect(toggle).toHaveAttribute("aria-pressed", "true");

		await user.click(toggle);

		expect(sheet).toHaveClass("sm:max-w-lg");
	});

	it("has no widen control unless asked", async () => {
		render(
			<AppSheet open onOpenChange={() => {}} heading={HEADING}>
				<p>Body</p>
			</AppSheet>,
		);
		await screen.findByRole("dialog");

		expect(
			screen.queryByRole("button", { name: "Wide panel" }),
		).not.toBeInTheDocument();
	});
});
