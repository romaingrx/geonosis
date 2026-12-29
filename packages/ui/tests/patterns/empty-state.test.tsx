import { Button } from "@geonosis/ui/button";
import { InfoIcon } from "@geonosis/ui/icons";
import {
	EmptyState,
	ErrorState,
	NoSearchResults,
} from "@geonosis/ui/patterns/empty-state";
import { Section } from "@geonosis/ui/patterns/section";
import { expectNoAxeViolations } from "@geonosis/ui/testing/axe";
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

describe("EmptyState", () => {
	it("has no axe violations with an icon, a description, and an action", async () => {
		const { container } = render(
			<EmptyState
				icon={InfoIcon}
				title="No issues yet"
				description="Issues that you open show here."
				action={<Button>Open an issue</Button>}
			/>,
		);
		await expectNoAxeViolations(container);
	});

	it("has no axe violations for no search results", async () => {
		const { container } = render(
			<NoSearchResults
				query="acme"
				resourceLabel="issues"
				action={<Button variant="outline">Clear search</Button>}
			/>,
		);
		await expectNoAxeViolations(container);
	});

	it("ranks the title at the current level", () => {
		render(
			<Section title="Offices">
				<EmptyState title="No offices yet" />
			</Section>,
		);
		expect(
			screen.getByRole("heading", { level: 3, name: "No offices yet" }),
		).toBeInTheDocument();
	});

	it("shows a section state as a line of text with its action, not a heading", async () => {
		const { container } = render(
			<Section title="Documents">
				<EmptyState
					variant="section"
					title="No document yet."
					action={<Button>Add a document</Button>}
				/>
			</Section>,
		);
		expect(screen.getByText("No document yet.")).toBeInTheDocument();
		expect(
			screen.queryByRole("heading", { name: "No document yet." }),
		).toBeNull();
		expect(
			screen.getByRole("button", { name: "Add a document" }),
		).toBeInTheDocument();
		await expectNoAxeViolations(container);
	});
});

describe("ErrorState", () => {
	it("ranks the title as the title of the page, whatever the nesting", () => {
		render(
			<Section title="Offices">
				<ErrorState title="Could not load this section." />
			</Section>,
		);
		expect(
			screen.getByRole("heading", {
				level: 1,
				name: "Could not load this section.",
			}),
		).toBeInTheDocument();
	});
});
