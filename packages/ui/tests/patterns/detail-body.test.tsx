import { DetailBody } from "@geonosis/ui/patterns/detail-layout";
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

describe("DetailBody", () => {
	it("keeps the reading order of a narrow body: header, facts, properties, aside, content, reference", () => {
		render(
			<DetailBody
				header={<button type="button">Header</button>}
				facts={<button type="button">Days open</button>}
				properties={<button type="button">Office</button>}
				aside={<button type="button">Luc Dupont</button>}
				reference={<button type="button">Mission</button>}
			>
				<button type="button">Overview</button>
			</DetailBody>,
		);

		expect(screen.getAllByRole("button").map((b) => b.textContent)).toEqual([
			"Header",
			"Days open",
			"Office",
			"Luc Dupont",
			"Overview",
			"Mission",
		]);
	});
});
