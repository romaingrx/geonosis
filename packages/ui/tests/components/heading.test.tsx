import { AppSheet } from "@geonosis/ui/components/app-sheet";
import {
	Heading,
	HeadingSection,
	SurfaceTitle,
} from "@geonosis/ui/components/heading";
import { Section } from "@geonosis/ui/patterns/section";
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

describe("<Heading>", () => {
	it("takes its look from size, independent of its rank", () => {
		render(<Heading size="page">Issues</Heading>);
		const heading = screen.getByRole("heading", { level: 2, name: "Issues" });
		expect(heading).toHaveClass("text-page");
	});

	it("lets a caller class override the recipe", () => {
		render(
			<Heading size="label" className="text-foreground">
				Holder
			</Heading>,
		);
		const heading = screen.getByRole("heading", { level: 2 });
		expect(heading).toHaveClass("text-foreground");
		expect(heading).not.toHaveClass("text-muted-foreground");
	});

	it("takes its rank from the nesting of sections", () => {
		render(
			<Section title="Issue">
				<Section title="Parties">
					<Section title="Author">
						<p>Marie Dupont</p>
					</Section>
				</Section>
			</Section>,
		);
		expect(
			screen.getByRole("heading", { level: 2, name: "Issue" }),
		).toBeInTheDocument();
		expect(
			screen.getByRole("heading", { level: 3, name: "Parties" }),
		).toBeInTheDocument();
		expect(
			screen.getByRole("heading", { level: 4, name: "Author" }),
		).toBeInTheDocument();
	});

	it("starts the body of a sheet at h3, whatever the level that opens it", async () => {
		render(
			<HeadingSection>
				<HeadingSection>
					<AppSheet open onOpenChange={() => {}} heading={{ title: "Issue" }}>
						<Section title="Parties">
							<p>Marie Dupont</p>
						</Section>
					</AppSheet>
				</HeadingSection>
			</HeadingSection>,
		);
		expect(
			await screen.findByRole("heading", { level: 2, name: "Issue" }),
		).toBeInTheDocument();
		expect(
			screen.getByRole("heading", { level: 3, name: "Parties" }),
		).toBeInTheDocument();
	});

	it("ranks a surface title on a page as the h1, whatever the nesting", () => {
		render(
			<HeadingSection>
				<SurfaceTitle size="page">Issue</SurfaceTitle>
			</HeadingSection>,
		);
		expect(
			screen.getByRole("heading", { level: 1, name: "Issue" }),
		).toBeInTheDocument();
	});

	it("ranks a surface title in a sheet as the h2", async () => {
		render(
			<AppSheet open onOpenChange={() => {}} heading={{ title: "Sheet" }}>
				<SurfaceTitle size="page">Issue</SurfaceTitle>
			</AppSheet>,
		);
		expect(
			await screen.findByRole("heading", { level: 2, name: "Issue" }),
		).toBeInTheDocument();
	});

	it("fails when the outline goes deeper than h6", () => {
		vi.spyOn(console, "error").mockImplementation(() => {});
		expect(() =>
			render(
				<HeadingSection>
					<HeadingSection>
						<HeadingSection>
							<HeadingSection>
								<HeadingSection>
									<Heading size="label">Too deep</Heading>
								</HeadingSection>
							</HeadingSection>
						</HeadingSection>
					</HeadingSection>
				</HeadingSection>,
			),
		).toThrow("The outline is deeper than h6.");
	});
});
