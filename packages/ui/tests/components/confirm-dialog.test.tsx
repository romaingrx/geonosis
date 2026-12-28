import { AppSheet } from "@geonosis/ui/components/app-sheet";
import {
	ConfirmProvider,
	useConfirm,
} from "@geonosis/ui/components/confirm-dialog";
import { expectNoAxeViolations } from "@geonosis/ui/testing/axe";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { holdExitAnimations, scrimSlots } from "../fixtures/overlays";

function Trigger({ subject }: { subject?: string | null }) {
	const confirm = useConfirm();
	return (
		<button
			type="button"
			onClick={() =>
				void confirm({
					title: "Delete contact?",
					description: "This action cannot be undone.",
					subject,
				})
			}
		>
			Delete
		</button>
	);
}

async function openConfirm(subject?: string | null): Promise<HTMLElement> {
	render(
		<ConfirmProvider>
			<Trigger subject={subject} />
		</ConfirmProvider>,
	);
	await userEvent.setup().click(screen.getByRole("button", { name: "Delete" }));
	return screen.findByRole("alertdialog", { name: "Delete contact?" });
}

function QueueTrigger({ results }: { results: Array<[string, boolean]> }) {
	const confirm = useConfirm();
	const ask = (title: string) =>
		void confirm({ title }).then((ok) => results.push([title, ok]));
	return (
		<button
			type="button"
			onClick={() => {
				ask("First?");
				ask("Second?");
			}}
		>
			Ask twice
		</button>
	);
}

async function askTwice(): Promise<Array<[string, boolean]>> {
	const results: Array<[string, boolean]> = [];
	render(
		<ConfirmProvider>
			<QueueTrigger results={results} />
		</ConfirmProvider>,
	);
	await userEvent
		.setup()
		.click(screen.getByRole("button", { name: "Ask twice" }));
	return results;
}

describe("ConfirmProvider — queue", () => {
	it("keeps the next confirmation open when the first is cancelled", async () => {
		const results = await askTwice();
		await screen.findByRole("alertdialog", { name: "First?" });

		await userEvent
			.setup()
			.click(screen.getByRole("button", { name: "Cancel" }));

		expect(
			await screen.findByRole("alertdialog", { name: "Second?" }),
		).toBeInTheDocument();
		expect(results).toEqual([["First?", false]]);
	});

	it("opens the next confirmation after the close animation of the first", async () => {
		const exit = holdExitAnimations();
		const results = await askTwice();
		const first = await screen.findByRole("alertdialog", { name: "First?" });

		await userEvent
			.setup()
			.click(screen.getByRole("button", { name: "Continue" }));

		expect(results).toEqual([["First?", true]]);
		expect(first).toHaveAttribute("data-closed");
		expect(first).toHaveTextContent("First?");
		expect(screen.queryByText("Second?")).toBeNull();

		exit.finish();

		expect(
			await screen.findByRole("alertdialog", { name: "Second?" }),
		).toBeInTheDocument();
	});
});

describe("ConfirmProvider — over a sheet", () => {
	it("keeps the scrim of the sheet and dims the sheet, though it is a separate root", async () => {
		render(
			<ConfirmProvider>
				<AppSheet open onOpenChange={() => {}} heading={{ title: "Panel" }}>
					<Trigger />
				</AppSheet>
			</ConfirmProvider>,
		);
		await userEvent
			.setup()
			.click(screen.getByRole("button", { name: "Delete" }));
		await screen.findByRole("alertdialog", { name: "Delete contact?" });

		await waitFor(() =>
			expect(
				document.querySelector('[data-slot="sheet-content"]'),
			).toHaveAttribute("data-covered"),
		);
		expect(scrimSlots()).toEqual(["sheet-overlay"]);
	});
});

describe("ConfirmProvider — subject", () => {
	it("has no axe violations while it is open", async () => {
		await expectNoAxeViolations(await openConfirm("Marie Dupont"));
	});

	it("names the record in the accessible description", async () => {
		const dialog = await openConfirm("Marie Dupont");
		expect(within(dialog).getByText("Marie Dupont")).toBeInTheDocument();
		expect(dialog).toHaveAccessibleDescription(
			"Marie Dupont This action cannot be undone.",
		);
	});

	it("marks a record whose name is empty", async () => {
		const dialog = await openConfirm(null);
		const subject = dialog.querySelector('[data-slot="confirm-subject"]');
		expect(subject).toHaveTextContent("—");
		expect(dialog).toHaveAccessibleDescription("This action cannot be undone.");
	});

	it("shows no subject when the caller gives none", async () => {
		const dialog = await openConfirm();
		expect(dialog.querySelector('[data-slot="confirm-subject"]')).toBeNull();
	});
});
