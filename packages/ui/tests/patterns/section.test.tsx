import { Button } from "@geonosis/ui/button";
import { Section } from "@geonosis/ui/patterns/section";
import { expectNoAxeViolations } from "@geonosis/ui/testing/axe";
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

describe("Section", () => {
	it("titles its content, with the count in the name", async () => {
		const { container } = render(
			<Section
				size="group"
				title="Parties"
				count={4}
				action={<Button>Add a party</Button>}
			>
				<p>Author</p>
			</Section>,
		);

		const heading = screen.getByRole("heading", {
			level: 2,
			name: "Parties 4",
		});
		expect(heading.closest("section")).toContainElement(
			screen.getByText("Author"),
		);
		await expectNoAxeViolations(container);
	});

	it("shows an empty section as one line: the title, None, and the action", async () => {
		const { container } = render(
			<Section
				title="Platforms"
				empty
				action={<Button>Add platform</Button>}
			/>,
		);

		const section = screen
			.getByRole("heading", { name: "Platforms" })
			.closest("section");
		expect(section).toHaveTextContent("PlatformsNoneAdd platform");
		await expectNoAxeViolations(container);
	});

	it("keeps the focus on the action when an empty section gets content", () => {
		const action = <Button>Add a party</Button>;
		const { rerender } = render(
			<Section title="Parties" empty action={action} />,
		);
		const add = screen.getByRole("button", { name: "Add a party" });
		add.focus();

		rerender(
			<Section title="Parties" count={1} action={action}>
				<p>Author</p>
			</Section>,
		);

		expect(screen.getByText("Author")).toBeInTheDocument();
		expect(add).toHaveFocus();
	});
});
