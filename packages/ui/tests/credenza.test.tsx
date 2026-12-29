import {
	Credenza,
	CredenzaBody,
	CredenzaContent,
	CredenzaFooter,
	CredenzaHeader,
	CredenzaTitle,
} from "@geonosis/ui/components/credenza";
import { setupViewport } from "@geonosis/ui/testing/viewport";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

function renderCredenza() {
	const onOpenChange = vi.fn();
	render(
		<Credenza open onOpenChange={onOpenChange}>
			<CredenzaContent>
				<CredenzaHeader>
					<CredenzaTitle>Invite a member</CredenzaTitle>
				</CredenzaHeader>
				<CredenzaBody>Body</CredenzaBody>
				<CredenzaFooter>Footer</CredenzaFooter>
			</CredenzaContent>
		</Credenza>,
	);
	return { onOpenChange, sheet: screen.getByRole("dialog") };
}

const SWIPE_HANDLE = '[data-slot="drawer-swipe-handle"]';

// The swipe gesture belongs to the Base UI drawer; it gets a manual check
// on a touch screen, not a jsdom test.
describe("Credenza on a phone", () => {
	setupViewport({ initial: "mobile" });

	it("renders a bottom sheet with a swipe handle", () => {
		const { sheet } = renderCredenza();

		expect(sheet).toHaveAttribute("data-slot", "credenza-content");
		expect(sheet.querySelector(SWIPE_HANDLE)).not.toBeNull();
	});

	it("keeps the header and the footer out of the body that scrolls", () => {
		const { sheet } = renderCredenza();

		const body = screen.getByText("Body");
		expect(body).toHaveClass("overflow-y-auto");
		expect(body.parentElement).toBe(sheet);
		expect(body).not.toContainElement(screen.getByText("Footer"));
		expect(body).not.toContainElement(screen.getByText("Invite a member"));
	});

	it("closes from the screen-reader Close button", async () => {
		const user = userEvent.setup();
		const { onOpenChange } = renderCredenza();

		await user.click(screen.getByRole("button", { name: "Close" }));

		expect(onOpenChange).toHaveBeenCalledWith(false, expect.anything());
	});
});

describe("Credenza on a desktop", () => {
	setupViewport({ initial: "desktop" });

	it("renders a centered dialog without a swipe handle", () => {
		const { sheet } = renderCredenza();

		expect(sheet).toHaveAttribute("data-slot", "credenza-content");
		expect(document.querySelector(SWIPE_HANDLE)).toBeNull();
	});
});
