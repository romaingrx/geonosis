import { InlineInput } from "@geonosis/ui/components/inline-edit";
import { expectNoAxeViolations } from "@geonosis/ui/testing/axe";
import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

function renderField(
	overrides: Partial<Parameters<typeof InlineInput>[0]> = {},
) {
	const onSave = vi.fn().mockResolvedValue(undefined);
	render(
		<InlineInput
			value="Acme"
			onSave={onSave}
			ariaLabel="Organization name"
			{...overrides}
		/>,
	);
	return {
		onSave,
		input: screen.getByRole("textbox", { name: "Organization name" }),
	};
}

describe("InlineInput", () => {
	it("saves an edit back to the old value during a save", async () => {
		const user = userEvent.setup();
		const ends: (() => void)[] = [];
		const onSave = vi.fn(
			() =>
				new Promise<void>((resolve) => {
					ends.push(resolve);
				}),
		);
		const { input } = renderField({ onSave });
		await user.type(input, "!");
		await user.tab();
		await user.type(input, "{Backspace}");
		await user.tab();

		await act(() => {
			ends[0]?.();
			return Promise.resolve();
		});

		expect(onSave.mock.calls).toEqual([["Acme!"], ["Acme"]]);
	});

	it("renders the value in an always-visible input", () => {
		const { input } = renderField();
		expect(input).toHaveValue("Acme");
	});

	it("has no axe violations with a validation error", async () => {
		const user = userEvent.setup();
		const { container } = render(
			<InlineInput
				value="Acme"
				onSave={vi.fn()}
				ariaLabel="Organization name"
				validate={(next) =>
					next.trim() === "" ? "Name is required." : undefined
				}
			/>,
		);
		await expectNoAxeViolations(container);

		const input = screen.getByRole("textbox", { name: "Organization name" });
		await user.clear(input);
		await user.type(input, "{Enter}");
		await screen.findByText("Name is required.");
		await expectNoAxeViolations(container);
	});

	it("saves on Enter when changed", async () => {
		const user = userEvent.setup();
		const { onSave, input } = renderField();
		await user.clear(input);
		await user.type(input, "Acme Bio{Enter}");
		expect(onSave).toHaveBeenCalledWith("Acme Bio");
	});

	it("saves on blur when changed", async () => {
		const user = userEvent.setup();
		const { onSave, input } = renderField();
		await user.clear(input);
		await user.type(input, "Acme Bio");
		await user.tab();
		expect(onSave).toHaveBeenCalledWith("Acme Bio");
	});

	it("does not save when the value is unchanged", async () => {
		const user = userEvent.setup();
		const { onSave, input } = renderField();
		await user.click(input);
		await user.tab();
		expect(onSave).not.toHaveBeenCalled();
	});

	it("reverts to the saved value on Escape without saving", async () => {
		const user = userEvent.setup();
		const onDiscard = vi.fn();
		const { onSave, input } = renderField({ onDiscard });
		await user.clear(input);
		await user.type(input, "Discarded");
		await user.keyboard("{Escape}");
		expect(onSave).not.toHaveBeenCalled();
		expect(onDiscard).toHaveBeenCalledOnce();
		expect(input).toHaveValue("Acme");
	});

	it("keeps the Escape that reverts a draft from the dialog around it", async () => {
		const user = userEvent.setup();
		const { input } = renderField();
		await user.type(input, " SA");
		const onDocumentKeyDown = vi.fn();
		document.addEventListener("keydown", onDocumentKeyDown);
		await user.keyboard("{Escape}");
		expect(onDocumentKeyDown).not.toHaveBeenCalled();
		expect(input).toHaveFocus();

		await user.keyboard("{Escape}");
		document.removeEventListener("keydown", onDocumentKeyDown);
		expect(onDocumentKeyDown).toHaveBeenCalledOnce();
	});

	it("blocks the save and shows the message when validation fails", async () => {
		const user = userEvent.setup();
		const { onSave, input } = renderField({
			validate: (next) =>
				next.trim() === "" ? "Name is required." : undefined,
		});
		await user.clear(input);
		await user.type(input, "{Enter}");
		expect(onSave).not.toHaveBeenCalled();
		expect(screen.getByText("Name is required.")).toBeInTheDocument();
		expect(input).toHaveAttribute("aria-invalid", "true");
	});

	it("surfaces a rejected save inline and keeps the draft", async () => {
		const user = userEvent.setup();
		const onSave = vi.fn().mockRejectedValue(new Error("Name is taken."));
		render(
			<InlineInput
				value="Acme"
				onSave={onSave}
				ariaLabel="Organization name"
			/>,
		);
		const input = screen.getByRole("textbox", { name: "Organization name" });
		await user.clear(input);
		await user.type(input, "Taken{Enter}");
		expect(await screen.findByText("Name is taken.")).toBeInTheDocument();
		expect(input).toHaveValue("Taken");
	});

	it("keeps the draft when a refused save rolls back an optimistic write", async () => {
		const user = userEvent.setup();
		let rejectSave: ((error: Error) => void) | undefined;
		const onSave = vi.fn(
			() =>
				new Promise<void>((_resolve, reject) => {
					rejectSave = reject;
				}),
		);
		const field = (value: string) => (
			<InlineInput value={value} onSave={onSave} ariaLabel="Amount" />
		);
		const { rerender } = render(field("10.00"));
		const input = screen.getByRole("textbox", { name: "Amount" });
		await user.clear(input);
		await user.type(input, "12.345{Enter}");

		// The cache shows the edit at once, then restores the old value.
		rerender(field("12.345"));
		rerender(field("10.00"));
		await act(() => {
			rejectSave?.(new Error("Use at most 2 decimals."));
			// A returned promise keeps the act scope open while the save settles.
			return Promise.resolve();
		});

		expect(screen.getByText("Use at most 2 decimals.")).toBeInTheDocument();
		expect(input).toHaveValue("12.345");
	});

	it("keeps the draft when the rollback renders after the refusal", async () => {
		const user = userEvent.setup();
		let rejectSave: ((error: Error) => void) | undefined;
		const onSave = vi.fn(
			() =>
				new Promise<void>((_resolve, reject) => {
					rejectSave = reject;
				}),
		);
		const field = (value: string) => (
			<InlineInput value={value} onSave={onSave} ariaLabel="Amount" />
		);
		const { rerender } = render(field("10.00"));
		const input = screen.getByRole("textbox", { name: "Amount" });
		await user.clear(input);
		await user.type(input, "12.345{Enter}");

		rerender(field("12.345"));
		await act(() => {
			rejectSave?.(new Error("Use at most 2 decimals."));
			// A returned promise keeps the act scope open while the save settles.
			return Promise.resolve();
		});
		rerender(field("10.00"));

		expect(screen.getByText("Use at most 2 decimals.")).toBeInTheDocument();
		expect(input).toHaveValue("12.345");
	});

	it("adds a line on Enter and saves a multiline value on Mod+Enter", async () => {
		const user = userEvent.setup();
		const { onSave, input } = renderField({ variant: "multiline" });
		await user.clear(input);
		await user.type(input, "Line 1{Enter}Line 2");
		expect(onSave).not.toHaveBeenCalled();
		await user.keyboard("{Control>}{Enter}{/Control}");
		expect(onSave).toHaveBeenCalledWith("Line 1\nLine 2");
	});

	it("keeps the focus on a refused field after Enter, not after Tab", async () => {
		const user = userEvent.setup();
		const { input } = renderField({
			onSave: vi.fn().mockRejectedValue(new Error("Name is taken.")),
		});
		await user.clear(input);
		await user.type(input, "Taken{Enter}");
		await screen.findByText("Name is taken.");
		expect(input).toHaveFocus();

		await user.tab();
		await screen.findByText("Name is taken.");
		expect(input).not.toHaveFocus();
	});

	it("is read-only when disabled", () => {
		const { input } = renderField({ disabled: true });
		expect(input).toBeDisabled();
		expect(input).toHaveValue("Acme");
	});

	it("adopts an external value change while the field is idle", () => {
		const onSave = vi.fn().mockResolvedValue(undefined);
		const { rerender } = render(
			<InlineInput
				value="Acme"
				onSave={onSave}
				ariaLabel="Organization name"
			/>,
		);
		const input = screen.getByRole("textbox", { name: "Organization name" });
		expect(input).toHaveValue("Acme");

		// A post-save refetch / another tab renames the organization.
		rerender(
			<InlineInput
				value="Acme Bio"
				onSave={onSave}
				ariaLabel="Organization name"
			/>,
		);
		expect(input).toHaveValue("Acme Bio");
	});

	it("does not clobber an in-progress edit when the value changes underneath it", async () => {
		const user = userEvent.setup();
		const onSave = vi.fn().mockResolvedValue(undefined);
		const { rerender } = render(
			<InlineInput
				value="Acme"
				onSave={onSave}
				ariaLabel="Organization name"
			/>,
		);
		const input = screen.getByRole("textbox", { name: "Organization name" });
		await user.clear(input);
		await user.type(input, "My Draft");

		// An external rename lands while the user is mid-edit (not yet saved).
		rerender(
			<InlineInput
				value="External"
				onSave={onSave}
				ariaLabel="Organization name"
			/>,
		);

		// The unsaved draft is preserved, not overwritten.
		expect(input).toHaveValue("My Draft");
		expect(onSave).not.toHaveBeenCalled();
	});

	it("saves an edit made during a save once that save ends", async () => {
		const user = userEvent.setup();
		const resolvers: Array<() => void> = [];
		const onSave = vi.fn(
			() =>
				new Promise<void>((resolve) => {
					resolvers.push(resolve);
				}),
		);
		render(
			<InlineInput
				value="Acme"
				onSave={onSave}
				ariaLabel="Organization name"
			/>,
		);
		const input = screen.getByRole("textbox", { name: "Organization name" });

		await user.clear(input);
		await user.type(input, "First{Enter}");
		await user.clear(input);
		await user.type(input, "Second{Enter}");
		expect(onSave).toHaveBeenCalledTimes(1);

		await act(() => {
			resolvers[0]?.();
			// A returned promise keeps the act scope open while the save settles.
			return Promise.resolve();
		});
		expect(onSave).toHaveBeenLastCalledWith("Second");
		await act(() => {
			resolvers[1]?.();
			// A returned promise keeps the act scope open while the save settles.
			return Promise.resolve();
		});
		expect(onSave).toHaveBeenCalledTimes(2);
	});

	it("discards a refused draft when it unmounts", async () => {
		const user = userEvent.setup();
		const onDiscard = vi.fn();
		const { unmount } = render(
			<InlineInput
				value="Acme"
				onSave={vi.fn().mockRejectedValue(new Error("Name is taken."))}
				onDiscard={onDiscard}
				ariaLabel="Organization name"
			/>,
		);
		const input = screen.getByRole("textbox", { name: "Organization name" });
		await user.clear(input);
		await user.type(input, "Taken{Enter}");
		await screen.findByText("Name is taken.");

		unmount();

		expect(onDiscard).toHaveBeenCalledOnce();
	});

	it("discards a draft that the server refuses after the field unmounts", async () => {
		const user = userEvent.setup();
		const onDiscard = vi.fn();
		let rejectSave: ((error: Error) => void) | undefined;
		const onSave = vi.fn(
			() =>
				new Promise<void>((_resolve, reject) => {
					rejectSave = reject;
				}),
		);
		const { unmount } = render(
			<InlineInput
				value="Acme"
				onSave={onSave}
				onDiscard={onDiscard}
				ariaLabel="Organization name"
			/>,
		);
		const input = screen.getByRole("textbox", { name: "Organization name" });
		await user.clear(input);
		await user.type(input, "Taken{Enter}");

		unmount();
		onDiscard.mockClear();
		await act(() => {
			rejectSave?.(new Error("Name is taken."));
			// A returned promise keeps the act scope open while the save settles.
			return Promise.resolve();
		});

		expect(onDiscard).toHaveBeenCalledOnce();
	});
});
