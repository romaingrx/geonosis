/**
 * Pins the `SidebarMenuButton` adornment contract: a `badge` (and the
 * shortcut chip) render in exactly one surface per sidebar state —
 * inline trailing group while expanded, inside the hover tooltip while
 * collapsed.
 */

import {
	SidebarMenuButton,
	SidebarProvider,
} from "@geonosis/ui/components/sidebar";
import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { renderWithTooltip } from "./fixtures/render";
import { findTooltip, queryTooltip } from "./fixtures/tooltip";

function renderButton({ open }: { open: boolean }) {
	return renderWithTooltip(
		<SidebarProvider defaultOpen={open}>
			<SidebarMenuButton tooltip="Runs" badge={<span>42</span>}>
				<span>Runs</span>
			</SidebarMenuButton>
		</SidebarProvider>,
	);
}

describe("SidebarMenuButton — badge surfaces", () => {
	it("renders the badge in the trailing group while expanded, not in a tooltip", async () => {
		const user = userEvent.setup();
		renderButton({ open: true });

		const button = screen.getByRole("button", { name: /Runs/ });
		const trailing = button.querySelector(
			'[data-slot="sidebar-menu-button-trailing"]',
		);
		expect(trailing).not.toBeNull();
		expect(trailing).toHaveTextContent("42");

		// Expanded sidebar: the tooltip surface stays suppressed. The wait
		// outlasts the quick delay of the row, so a wrong tooltip would open.
		await user.hover(button);
		await new Promise((resolve) => {
			setTimeout(resolve, 400);
		});
		expect(queryTooltip()).not.toBeInTheDocument();
	});

	it("keeps the label as the row's last <span> so the truncate selector targets it", () => {
		// The row's cva applies `[&>span:last-child]:truncate`. The trailing
		// adornment wrapper must not be a <span>, or it steals the truncation
		// from the label and long labels overflow instead of ellipsizing.
		renderButton({ open: true });

		const button = screen.getByRole("button", { name: /Runs/ });
		const directSpans = Array.from(button.children).filter(
			(el): el is HTMLSpanElement => el.tagName === "SPAN",
		);
		const lastSpan = directSpans.at(-1);
		expect(lastSpan).toHaveTextContent("Runs");
		expect(lastSpan).not.toHaveAttribute(
			"data-slot",
			"sidebar-menu-button-trailing",
		);
	});

	it("folds the badge into the hover tooltip while collapsed", async () => {
		const user = userEvent.setup();
		renderButton({ open: false });

		const button = screen.getByRole("button", { name: /Runs/ });
		await user.hover(button);
		const tooltip = await findTooltip();
		expect(tooltip).toHaveTextContent("Runs");
		expect(within(tooltip).getByText("42")).toBeInTheDocument();
	});

	it("renders the shortcut in the trailing group while expanded", () => {
		renderWithTooltip(
			<SidebarProvider defaultOpen>
				<SidebarMenuButton shortcut={<kbd>⌘L</kbd>}>
					<span>Runs</span>
				</SidebarMenuButton>
			</SidebarProvider>,
		);
		const trailing = screen
			.getByRole("button", { name: /Runs/ })
			.querySelector('[data-slot="sidebar-menu-button-trailing"]');
		expect(trailing).toHaveTextContent("⌘L");
	});

	it("shows the shortcut as the tooltip while collapsed, without a label tooltip", async () => {
		const user = userEvent.setup();
		renderWithTooltip(
			<SidebarProvider defaultOpen={false}>
				<SidebarMenuButton shortcut={<kbd>⌘L</kbd>}>
					<span>Runs</span>
				</SidebarMenuButton>
			</SidebarProvider>,
		);
		const button = screen.getByRole("button", { name: /Runs/ });
		expect(
			button.querySelector('[data-slot="sidebar-menu-button-trailing"]'),
		).toBeNull();
		await user.hover(button);
		expect(await findTooltip()).toHaveTextContent("⌘L");
	});

	it("renders no trailing group without badge or shortcut", () => {
		renderWithTooltip(
			<SidebarProvider>
				<SidebarMenuButton>
					<span>Runs</span>
				</SidebarMenuButton>
			</SidebarProvider>,
		);
		expect(
			document.querySelector('[data-slot="sidebar-menu-button-trailing"]'),
		).toBeNull();
	});
});
