import { InlineEdit } from "@geonosis/ui/components/inline-edit";
import { expectNoAxeViolations } from "@geonosis/ui/testing/axe";
import {
	act,
	fireEvent,
	render,
	screen,
	waitFor,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, onTestFinished, vi } from "vitest";

describe("InlineEdit", () => {
	it("renders value in display mode and enters edit on click", async () => {
		const user = userEvent.setup();
		const onSave = vi.fn().mockResolvedValue(undefined);
		render(<InlineEdit value="Hello" onSave={onSave} ariaLabel="Edit title" />);

		const display = screen.getByRole("button", { name: "Edit title: Hello" });
		expect(display).toHaveTextContent("Hello");

		await user.click(display);
		expect(screen.getByRole("textbox", { name: "Edit title" })).toHaveValue(
			"Hello",
		);
	});

	it("has no axe violations in display and edit mode", async () => {
		const user = userEvent.setup();
		const { container } = render(
			<InlineEdit value="Hello" onSave={vi.fn()} ariaLabel="Edit title" />,
		);
		await expectNoAxeViolations(container);

		await user.click(screen.getByRole("button", { name: "Edit title: Hello" }));
		await expectNoAxeViolations(container);
	});

	it("has no axe violations with a validation error", async () => {
		const user = userEvent.setup();
		const { container } = render(
			<InlineEdit
				value="Hello"
				onSave={vi.fn()}
				ariaLabel="Edit title"
				validate={(v) => (v.trim() === "" ? "Required" : undefined)}
			/>,
		);
		await user.click(screen.getByRole("button", { name: "Edit title: Hello" }));
		await user.clear(screen.getByRole("textbox", { name: "Edit title" }));
		await user.keyboard("{Enter}");
		await screen.findByText("Required");
		await expectNoAxeViolations(container);
	});

	it("keeps the focus in the field after the server refuses the text", async () => {
		const user = userEvent.setup();
		const onSave = vi.fn().mockRejectedValue(new Error("Too long"));
		render(<InlineEdit value="Hello" onSave={onSave} ariaLabel="Edit title" />);
		await user.click(screen.getByRole("button", { name: "Edit title: Hello" }));

		await user.keyboard("!{Enter}");

		await waitFor(() => expect(onSave).toHaveBeenCalledOnce());
		await waitFor(() =>
			expect(screen.getByRole("textbox", { name: "Edit title" })).toHaveFocus(),
		);
	});

	it("leaves the focus in another field after the server refuses the text", async () => {
		const user = userEvent.setup();
		const refusals: (() => void)[] = [];
		const onSave = () =>
			new Promise<void>((_resolve, reject) => {
				refusals.push(() => reject(new Error("Too long")));
			});
		render(
			<>
				<InlineEdit value="Hello" onSave={onSave} ariaLabel="Edit title" />
				<input aria-label="Other" />
			</>,
		);
		await user.click(screen.getByRole("button", { name: "Edit title: Hello" }));
		await user.keyboard("!{Enter}");
		await user.click(screen.getByRole("textbox", { name: "Other" }));

		await act(() => {
			for (const refuse of refusals) refuse();
			return Promise.resolve();
		});

		expect(screen.getByRole("textbox", { name: "Other" })).toHaveFocus();
	});

	it("saves on Enter for single-line", async () => {
		const user = userEvent.setup();
		const onSave = vi.fn().mockResolvedValue(undefined);
		render(<InlineEdit value="Hello" onSave={onSave} ariaLabel="Edit title" />);
		await user.click(screen.getByRole("button", { name: "Edit title: Hello" }));
		const input = screen.getByRole("textbox", { name: "Edit title" });
		await user.clear(input);
		await user.type(input, "Next{Enter}");
		expect(onSave).toHaveBeenCalledWith("Next");
	});

	it("cancels on Escape without calling onSave", async () => {
		const user = userEvent.setup();
		const onSave = vi.fn().mockResolvedValue(undefined);
		render(<InlineEdit value="Hello" onSave={onSave} ariaLabel="Edit title" />);
		await user.click(screen.getByRole("button", { name: "Edit title: Hello" }));
		const input = screen.getByRole("textbox", { name: "Edit title" });
		await user.clear(input);
		await user.type(input, "Next");
		await user.keyboard("{Escape}");
		const display = await screen.findByRole("button", {
			name: "Edit title: Hello",
		});
		expect(onSave).not.toHaveBeenCalled();
		expect(display).toHaveTextContent("Hello");
		expect(display).toHaveFocus();
	});

	it("keeps Escape from the sheet around it", async () => {
		const user = userEvent.setup();
		const onKeyDown = vi.fn();
		document.addEventListener("keydown", onKeyDown);
		onTestFinished(() => document.removeEventListener("keydown", onKeyDown));
		render(
			<InlineEdit value="Hello" onSave={vi.fn()} ariaLabel="Edit title" />,
		);
		await user.click(screen.getByRole("button", { name: "Edit title: Hello" }));

		await user.keyboard("{Escape}");

		expect(onKeyDown).not.toHaveBeenCalled();
	});

	it("stays closed while the Enter that ended it is held", async () => {
		const user = userEvent.setup();
		render(
			<InlineEdit value="Hello" onSave={vi.fn()} ariaLabel="Edit title" />,
		);
		await user.click(screen.getByRole("button", { name: "Edit title: Hello" }));
		await user.keyboard("{Enter}");
		const display = screen.getByRole("button", { name: "Edit title: Hello" });

		fireEvent.keyDown(display, { key: "Enter", repeat: true });

		expect(display).toBeInTheDocument();
	});

	it("gives the focus back to the text after Enter saves", async () => {
		const user = userEvent.setup();
		const onSave = vi.fn().mockResolvedValue(undefined);
		render(<InlineEdit value="Hello" onSave={onSave} ariaLabel="Edit title" />);
		await user.click(screen.getByRole("button", { name: "Edit title: Hello" }));
		await user.keyboard("Next{Enter}");

		await waitFor(() =>
			expect(
				screen.getByRole("button", { name: "Edit title: Hello" }),
			).toHaveFocus(),
		);
	});

	it("shows client validation error and stays in edit mode", async () => {
		const user = userEvent.setup();
		const onSave = vi.fn().mockResolvedValue(undefined);
		render(
			<InlineEdit
				value="Hello"
				onSave={onSave}
				ariaLabel="Edit title"
				validate={(v) => (v.trim() === "" ? "Required" : undefined)}
			/>,
		);
		await user.click(screen.getByRole("button", { name: "Edit title: Hello" }));
		const input = screen.getByRole("textbox", { name: "Edit title" });
		await user.clear(input);
		await user.type(input, "{Enter}");
		expect(onSave).not.toHaveBeenCalled();
		expect(input).toHaveAccessibleDescription("Required");
	});

	it("surfaces server error and stays in edit mode", async () => {
		const user = userEvent.setup();
		const onSave = vi.fn().mockRejectedValue(new Error("Name taken"));
		render(<InlineEdit value="Hello" onSave={onSave} ariaLabel="Edit title" />);
		await user.click(screen.getByRole("button", { name: "Edit title: Hello" }));
		const input = screen.getByRole("textbox", { name: "Edit title" });
		await user.clear(input);
		await user.type(input, "Duplicate{Enter}");
		await screen.findByText("Name taken");
		expect(
			screen.getByRole("textbox", { name: "Edit title" }),
		).toBeInTheDocument();
	});

	it("is non-interactive when disabled", async () => {
		const user = userEvent.setup();
		const onSave = vi.fn().mockResolvedValue(undefined);
		render(
			<InlineEdit
				value="Hello"
				onSave={onSave}
				ariaLabel="Edit title"
				disabled
			/>,
		);
		// Disabled mode renders static text — no button role, no click handler.
		expect(screen.queryByRole("button")).not.toBeInTheDocument();
		await user.click(screen.getByText("Hello"));
		expect(
			screen.queryByRole("textbox", { name: "Edit title" }),
		).not.toBeInTheDocument();
	});
});
