import { expectNoAxeViolations } from "@geonosis/ui/testing/axe";
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import {
	PersonAvatar,
	PersonChip,
	personInitials,
} from "../../src/components/person";

/**
 * jsdom never loads an image, so Base UI shows the fallback even when
 * `src` is set. The tests therefore pin the fallback, not an `<img>`.
 */

describe("<PersonAvatar>", () => {
	it("shows the two initials at once when no src is given", () => {
		render(<PersonAvatar initials="SL" />);
		expect(screen.getByText("SL")).toBeInTheDocument();
	});

	it("waits before it falls back to the initials when src is given", async () => {
		render(<PersonAvatar initials="AL" src="https://example.test/a.png" />);
		expect(screen.queryByText("AL")).not.toBeInTheDocument();
		expect(await screen.findByText("AL")).toBeInTheDocument();
	});

	it("shows a dot for a person without initials", () => {
		render(<PersonAvatar initials="" />);
		expect(screen.getByText("·")).toBeInTheDocument();
	});

	it("shows a machine icon, not the initials, for a service actor", () => {
		const { container } = render(<PersonAvatar initials="NS" kind="service" />);
		expect(container.querySelector("svg")).toBeInTheDocument();
		expect(screen.queryByText("NS")).not.toBeInTheDocument();
	});

	it("draws a company as a square and a person as a circle", () => {
		const { container } = render(
			<>
				<PersonAvatar initials="GC" kind="company" />
				<PersonAvatar initials="LD" />
			</>,
		);
		const [company, person] = container.querySelectorAll(
			'[data-slot="avatar"]',
		);
		expect(company?.className).toContain("rounded-md");
		expect(person?.className).toContain("rounded-full");
	});

	it("hides the avatar from assistive technology", async () => {
		const { container } = render(<PersonAvatar initials="AL" />);
		expect(container.firstElementChild).toHaveAttribute("aria-hidden", "true");
		await expectNoAxeViolations(container);
	});
});

describe("<PersonChip>", () => {
	it("shows the avatar, the name and the role", async () => {
		const { container } = render(
			<PersonChip initials="LD" name="Luc Dupont" roleLabel="Author" />,
		);
		expect(screen.getByText("LD")).toBeInTheDocument();
		expect(screen.getByText("Luc Dupont")).toBeInTheDocument();
		expect(screen.getByText("Author")).toBeInTheDocument();
		await expectNoAxeViolations(container);
	});
});

describe("personInitials", () => {
	it.each([
		["Sophie Lambert", "SL"],
		["Group Central SA", "GC"],
		["Luc", "LU"],
		["  élise   dubois ", "ÉD"],
		["(Group) Central", "GC"],
		["O'Brien", "OB"],
		["& —", ""],
	])("gives %j the initials %j", (name, initials) => {
		expect(personInitials(name)).toBe(initials);
	});
});
