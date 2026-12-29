import { Button } from "@geonosis/ui/button";
import { DetailHeader } from "@geonosis/ui/patterns/detail-layout";
import { expectNoAxeViolations } from "@geonosis/ui/testing/axe";
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

describe("DetailHeader", () => {
	it("titles the page in human words, with its facts under the title", async () => {
		const { container } = render(
			<DetailHeader
				title="Luc Dupont · Atlas 208"
				badges={<span>Active</span>}
				meta={<span>Sep 26, 2026</span>}
				action={<Button>Close issue</Button>}
				menu={<Button aria-label="More actions">…</Button>}
			/>,
		);

		expect(
			screen.getByRole("heading", {
				level: 1,
				name: "Luc Dupont · Atlas 208",
			}),
		).toBeInTheDocument();
		expect(screen.getByText("Sep 26, 2026")).toBeInTheDocument();
		expect(
			screen.getByRole("button", { name: "Close issue" }),
		).toBeInTheDocument();
		expect(
			screen.getByRole("button", { name: "More actions" }),
		).toBeInTheDocument();
		await expectNoAxeViolations(container);
	});

	it("reads the title label when the title shows no value", () => {
		render(<DetailHeader title="—" titleLabel="No title" />);

		expect(
			screen.getByRole("heading", { level: 1, name: "No title" }),
		).toBeInTheDocument();
	});
});
