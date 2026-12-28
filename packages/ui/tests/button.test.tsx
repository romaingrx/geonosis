import { Button } from "@geonosis/ui/button";
import { expectNoAxeViolations } from "@geonosis/ui/testing/axe";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

describe("<Button loading>", () => {
	it("keeps the focus and ignores clicks while it loads", async () => {
		const user = userEvent.setup();
		const onClick = vi.fn();
		const { rerender } = render(<Button onClick={onClick}>Load more</Button>);

		await user.click(screen.getByRole("button", { name: "Load more" }));
		expect(onClick).toHaveBeenCalledTimes(1);

		rerender(
			<Button loading onClick={onClick}>
				Load more
			</Button>,
		);
		const button = screen.getByRole("button", { name: "Load more" });
		expect(button).toHaveFocus();
		expect(button).toHaveAttribute("aria-disabled", "true");
		expect(button).toHaveAttribute("aria-busy", "true");

		await user.keyboard("{Enter}");
		await user.keyboard(" ");
		expect(onClick).toHaveBeenCalledTimes(1);
	});

	it("does not submit its form while it loads", async () => {
		const user = userEvent.setup();
		const onSubmit = vi.fn((event: SubmitEvent) => event.preventDefault());
		render(
			<form ref={(form) => form?.addEventListener("submit", onSubmit)}>
				<input aria-label="Code" />
				<Button type="submit" loading>
					Verify
				</Button>
			</form>,
		);

		await user.type(screen.getByRole("textbox", { name: "Code" }), "1{Enter}");
		screen.getByRole("button", { name: "Verify" }).click();

		expect(onSubmit).not.toHaveBeenCalled();
	});

	it("has no axe violations in each state", async () => {
		const { container } = render(
			<>
				<Button>Save</Button>
				<Button loading>Load more</Button>
				<Button disabled>Delete</Button>
			</>,
		);
		await expectNoAxeViolations(container);
	});

	it("keeps a plain disabled button native", () => {
		render(<Button disabled>Save</Button>);
		expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();
	});
});
