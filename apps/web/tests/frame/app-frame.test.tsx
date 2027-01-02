import {
	handleGetGoal,
	handleListIssues,
	handleListMaps,
	handleListVersions,
} from "@geonosis/api/msw";
import { makeGoal } from "@geonosis/logic/testing";
import { setupViewport } from "@geonosis/ui/testing/viewport";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it } from "vitest";
import { CONTENT_ID } from "../../src/components/content";
import {
	APP_PAGES,
	SETTINGS,
	SETTINGS_PAGES,
} from "../../src/frame/navigation";
import { useSidebarStore } from "../../src/frame/sidebar-store";
import { setupApp } from "../app";
import { reloadStore } from "../reload-store";

const { server, openApp } = setupApp();
const viewport = setupViewport();

beforeEach(() => {
	server.use(
		handleListIssues({ body: { items: [], next: null } }),
		handleListMaps({ body: { items: [], next: null } }),
	);
});

async function pages(name = "Pages") {
	return within(await screen.findByRole("navigation", { name }));
}

describe("the frame of the app", () => {
	it("links every page that a command opens, but the one a button opens", () => {
		const { router } = openApp("/issues");
		const destinations = Object.values({ ...router.routesById }).filter(
			({ options }) => options.staticData.destination,
		);
		expect(destinations.map(({ to }) => to).toSorted()).toEqual(
			[...APP_PAGES, "/goals/new", SETTINGS, ...SETTINGS_PAGES].toSorted(),
		);
	});

	it("marks the page that a person is on", async () => {
		const user = userEvent.setup();
		const { router } = openApp("/issues");
		const nav = await pages();
		expect(nav.getByRole("link", { name: "Issues" })).toHaveAttribute(
			"aria-current",
			"page",
		);
		await user.click(nav.getByRole("link", { name: "Map" }));
		await waitFor(() => expect(router.state.location.pathname).toBe("/map"));
		expect(nav.getByRole("link", { name: "Map" })).toHaveAttribute(
			"aria-current",
			"page",
		);
		expect(nav.getByRole("link", { name: "Issues" })).not.toHaveAttribute(
			"aria-current",
		);
	});

	it("shows the pages of the settings in the settings, and a way back", async () => {
		const user = userEvent.setup();
		const { router } = openApp("/issues");
		await user.click(await screen.findByRole("link", { name: "Settings" }));
		const nav = await pages("Settings");
		expect(nav.getByRole("link", { name: "Preferences" })).toBeVisible();
		await user.click(screen.getByRole("link", { name: "Back to the app" }));
		await waitFor(() => expect(router.state.location.pathname).toBe("/issues"));
	});

	it("keeps the sidebar as a person left it", async () => {
		const user = userEvent.setup();
		openApp("/issues");
		await screen.findByRole("navigation", { name: "Pages" });
		await user.keyboard("{Control>}b{/Control}");
		expect(useSidebarStore.getState().isOpen).toBe(false);
		await reloadStore(useSidebarStore);
		expect(useSidebarStore.getState().isOpen).toBe(false);
	});

	it("marks the goals on the page of a goal", async () => {
		server.use(
			handleGetGoal({ body: makeGoal({ number: 5 }) }),
			handleListVersions({ body: { items: [] } }),
		);
		openApp("/goals/5");
		const nav = await pages();
		expect(nav.getByRole("link", { name: "Goals" })).toHaveAttribute(
			"data-active",
			"true",
		);
	});

	it("gives the keys that scroll to a page that opens", async () => {
		const user = userEvent.setup();
		openApp("/settings/preferences");
		await screen.findByRole("heading", { name: "Preferences" });
		const content = document.activeElement;
		expect(content).toHaveAttribute("id", CONTENT_ID);
		await user.click(screen.getByRole("link", { name: "Back to the app" }));
		await pages();
		await waitFor(() =>
			expect(document.activeElement).toHaveAttribute("id", CONTENT_ID),
		);
		expect(document.activeElement).not.toBe(content);
	});

	it("moves the focus past the sidebar", async () => {
		const user = userEvent.setup();
		openApp("/map");
		const skip = await screen.findByRole("link", { name: "Skip to content" });
		await user.click(skip);
		expect(document.activeElement).toHaveAttribute("id", CONTENT_ID);
	});

	it("closes the drawer of a phone when a page opens", async () => {
		viewport.setMobile();
		const user = userEvent.setup();
		const { router } = openApp("/issues");
		await user.click(
			await screen.findByRole("button", { name: "Toggle sidebar" }),
		);
		const drawer = await screen.findByRole("dialog");
		await user.click(within(drawer).getByRole("link", { name: "Map" }));
		await waitFor(() =>
			expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
		);
		expect(router.state.location.pathname).toBe("/map");
	});
});
