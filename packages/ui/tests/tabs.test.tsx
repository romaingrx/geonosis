import { Tabs, TabsContent, TabsList, TabsTrigger } from "@geonosis/ui/tabs";
import { expectNoAxeViolations } from "@geonosis/ui/testing/axe";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const isActiveTab = (element: HTMLElement) =>
	element.getAttribute("aria-selected") === "true";

describe("Tabs", () => {
	it("has no axe violations", async () => {
		const { container } = render(
			<Tabs defaultValue="overview">
				<TabsList>
					<TabsTrigger value="overview">Overview</TabsTrigger>
					<TabsTrigger value="projects">Projects</TabsTrigger>
				</TabsList>
				<TabsContent value="overview">Overview panel</TabsContent>
				<TabsContent value="projects">Projects panel</TabsContent>
			</Tabs>,
		);
		await expectNoAxeViolations(container);
	});

	it("shows the panel of the tab that an arrow key moves the focus to", async () => {
		const user = userEvent.setup();
		render(
			<Tabs defaultValue="overview">
				<TabsList>
					<TabsTrigger value="overview">Overview</TabsTrigger>
					<TabsTrigger value="projects">Projects</TabsTrigger>
				</TabsList>
				<TabsContent value="overview">Overview panel</TabsContent>
				<TabsContent value="projects">Projects panel</TabsContent>
			</Tabs>,
		);

		await user.click(screen.getByRole("tab", { name: "Overview" }));
		await user.keyboard("{ArrowRight}");

		expect(screen.getByRole("tab", { name: "Projects" })).toHaveAttribute(
			"aria-selected",
			"true",
		);
		expect(screen.getByText("Projects panel")).toBeVisible();
	});

	it.each([
		["line", 1],
		["default", 0],
	] as const)("renders %s tabs with %i sliding indicator", (variant, count) => {
		const { container } = render(
			<Tabs defaultValue="overview">
				<TabsList variant={variant}>
					<TabsTrigger value="overview">Overview</TabsTrigger>
					<TabsTrigger value="projects">Projects</TabsTrigger>
				</TabsList>
			</Tabs>,
		);

		expect(
			container.querySelectorAll('[data-slot="tabs-indicator"]'),
		).toHaveLength(count);
	});

	describe("line indicator on a tab at a fractional position", () => {
		beforeEach(() => {
			// jsdom has no layout. Place the active tab at (12.5, 3.5) with a
			// 80.5 x 25 border box; the integer offsets agree within Base UI's
			// rounding tolerance, so the indicator takes the fractional rect.
			vi.spyOn(HTMLElement.prototype, "offsetLeft", "get").mockImplementation(
				function (this: HTMLElement) {
					return isActiveTab(this) ? 12 : 0;
				},
			);
			vi.spyOn(HTMLElement.prototype, "offsetTop", "get").mockImplementation(
				function (this: HTMLElement) {
					return isActiveTab(this) ? 3 : 0;
				},
			);
			vi.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockImplementation(
				function (this: HTMLElement) {
					return isActiveTab(this) ? 81 : 0;
				},
			);
			vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockImplementation(
				function (this: HTMLElement) {
					return isActiveTab(this) ? 25 : 0;
				},
			);
			vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(
				function (this: Element) {
					return this instanceof HTMLElement && isActiveTab(this)
						? new DOMRect(12.5, 3.5, 80.5, 25)
						: new DOMRect(0, 0, 0, 0);
				},
			);
		});

		afterEach(() => {
			vi.restoreAllMocks();
		});

		it.each([
			["horizontal", "translateX(14px) scaleX(78)"],
			["vertical", "translateY(5px) scaleY(23)"],
		] as const)(
			"moves the %s underline by whole pixels on the tab axis only",
			(orientation, transform) => {
				const { container } = render(
					<Tabs defaultValue="overview" orientation={orientation}>
						<TabsList variant="line">
							<TabsTrigger
								value="overview"
								style={{ width: "80.5px", height: "25px" }}
							>
								Overview
							</TabsTrigger>
							<TabsTrigger value="projects">Projects</TabsTrigger>
						</TabsList>
					</Tabs>,
				);

				const indicator = container.querySelector<HTMLElement>(
					'[data-slot="tabs-indicator"]',
				);
				expect(indicator?.style.transform).toBe(transform);
			},
		);
	});
});
