import { ListGroup } from "@geonosis/ui/components/list-group";
import { expectNoAxeViolations } from "@geonosis/ui/testing/axe";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";

describe("<ListGroup>", () => {
	it("names the group with its count and closes its rows", async () => {
		const user = userEvent.setup();
		const { container } = render(
			<ListGroup title="Active" count={2}>
				<ul>
					<li>BRU-1</li>
					<li>BRU-2</li>
				</ul>
			</ListGroup>,
		);

		const header = screen.getByRole("button", { name: "Active 2" });
		expect(screen.getByRole("heading", { level: 2 })).toContainElement(header);
		expect(screen.getByText("BRU-1")).toBeVisible();
		await expectNoAxeViolations(container);

		await user.click(header);
		expect(header).toHaveAttribute("aria-expanded", "false");
		expect(screen.getByText("BRU-1")).not.toBeVisible();
	});

	it("starts closed on request", () => {
		render(
			<ListGroup title="Closed" count={1} defaultOpen={false}>
				<p>BRU-9</p>
			</ListGroup>,
		);

		expect(screen.getByText("BRU-9")).not.toBeVisible();
	});
});
