import { Card, CardContent, CardHeader, CardTitle } from "@geonosis/ui/card";
import { Heading } from "@geonosis/ui/components/heading";
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

describe("Card", () => {
	it("ranks the headings of its content under its title", () => {
		render(
			<Card>
				<CardHeader>
					<CardTitle>Holder</CardTitle>
				</CardHeader>
				<CardContent>
					<Heading size="label">Address</Heading>
				</CardContent>
			</Card>,
		);

		expect(
			screen.getByRole("heading", { level: 2, name: "Holder" }),
		).toBeInTheDocument();
		expect(
			screen.getByRole("heading", { level: 3, name: "Address" }),
		).toBeInTheDocument();
	});
});
