import { SubmitButton, SubmitIconButton } from "@geonosis/ui/forms";
import { TooltipProvider } from "@geonosis/ui/tooltip";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

function Harness({
	pending,
	disabled = false,
	onSubmit,
}: {
	pending: boolean;
	disabled?: boolean;
	onSubmit: () => void;
}) {
	return (
		<form
			onSubmit={(event) => {
				event.preventDefault();
				onSubmit();
			}}
		>
			<input aria-label="Name" />
			<SubmitButton pending={pending} disabled={disabled}>
				Save
			</SubmitButton>
		</form>
	);
}

describe("<SubmitButton>", () => {
	it("keeps the focus while it loads and hides the spinner from the accessible name", async () => {
		const user = userEvent.setup();
		const onSubmit = vi.fn();
		const { rerender } = render(
			<Harness pending={false} onSubmit={onSubmit} />,
		);

		await user.click(screen.getByRole("button", { name: /Save/ }));
		expect(onSubmit).toHaveBeenCalledTimes(1);

		rerender(<Harness pending onSubmit={onSubmit} />);
		const button = screen.getByRole("button", { name: /Save/ });
		expect(button).toHaveFocus();
		expect(button).toHaveAttribute("aria-disabled", "true");
		expect(button).toHaveAttribute("aria-busy", "true");
		expect(button).not.toHaveAccessibleName(/Loading/);
	});

	it("submits the form on Ctrl+Enter", async () => {
		const user = userEvent.setup();
		const onSubmit = vi.fn();
		render(<Harness pending={false} onSubmit={onSubmit} />);

		await user.click(screen.getByRole("textbox", { name: "Name" }));
		await user.keyboard("{Control>}{Enter}{/Control}");

		expect(onSubmit).toHaveBeenCalledTimes(1);
	});

	it("keeps the focus when a save ends with the button disabled, and does not submit", async () => {
		const user = userEvent.setup();
		const onSubmit = vi.fn();
		const { rerender } = render(<Harness pending onSubmit={onSubmit} />);
		const button = screen.getByRole("button", { name: /Save/ });
		button.focus();

		rerender(<Harness pending={false} disabled onSubmit={onSubmit} />);
		expect(button).toHaveFocus();
		expect(button).toHaveAttribute("aria-disabled", "true");
		expect(button).not.toHaveAttribute("aria-busy");

		await user.click(button);
		await user.keyboard("{Enter}");
		await user.keyboard("{Control>}{Enter}{/Control}");
		await user.type(screen.getByRole("textbox", { name: "Name" }), "a{Enter}");
		await user.keyboard("{Control>}{Enter}{/Control}");

		expect(onSubmit).not.toHaveBeenCalled();
	});

	it("does not submit while it loads", async () => {
		const user = userEvent.setup();
		const onSubmit = vi.fn();
		render(<Harness pending onSubmit={onSubmit} />);

		await user.click(screen.getByRole("button", { name: /Save/ }));
		await user.type(screen.getByRole("textbox", { name: "Name" }), "a{Enter}");
		await user.keyboard("{Control>}{Enter}{/Control}");

		expect(onSubmit).not.toHaveBeenCalled();
	});
});

const SendButton = ({ pending }: { pending: boolean }) => (
	<TooltipProvider>
		<SubmitIconButton label="Send" pending={pending}>
			<svg data-testid="icon" />
		</SubmitIconButton>
	</TooltipProvider>
);

describe("<SubmitIconButton>", () => {
	it("shows the spinner in the place of the icon", () => {
		const { rerender } = render(<SendButton pending={false} />);
		expect(screen.getByTestId("icon")).toBeVisible();

		rerender(<SendButton pending />);
		expect(screen.queryByTestId("icon")).toBeNull();
		expect(screen.getByRole("button", { name: "Send" })).toHaveAttribute(
			"aria-busy",
			"true",
		);
	});
});
