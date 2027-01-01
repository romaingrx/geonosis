import { activateLocale } from "@geonosis/i18n/activate";
import { expectNoAxeViolations } from "@geonosis/ui/testing/axe";
import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { usePreferences } from "../../src/features/preferences/store";
import { setupApp } from "../app";
import { reloadStore } from "../reload-store";

const { openApp } = setupApp();

// The first load of a catalog can take longer than a test waits for a text.
beforeAll(async () => {
	await activateLocale("fr");
	await activateLocale("en");
});

afterEach(() => activateLocale("en"));

describe("the preferences", () => {
	it("opens from the settings", async () => {
		const { container } = openApp("/settings");
		expect(
			await screen.findByRole("heading", { name: "Preferences" }),
		).toBeVisible();
		await expectNoAxeViolations(container);
	});

	it("keeps the theme", async () => {
		const user = userEvent.setup();
		openApp("/settings/preferences");
		await user.click(await screen.findByRole("radio", { name: "Dark" }));
		expect(document.documentElement).toHaveClass("dark");
		await reloadStore(usePreferences);
		expect(usePreferences.getState().theme).toBe("dark");
	});

	it("changes the language of the whole app at once", async () => {
		const user = userEvent.setup();
		openApp("/settings/preferences");
		await user.click(await screen.findByRole("button", { name: "Français" }));
		expect(
			await screen.findByRole("heading", { name: "Préférences" }),
		).toBeVisible();
		expect(screen.getByRole("radio", { name: "Sombre" })).toBeVisible();
		expect(document.documentElement).toHaveAttribute("lang", "fr");
		await reloadStore(usePreferences);
		expect(usePreferences.getState().locale).toBe("fr");
	});

	it("ignores a saved value that it does not know", async () => {
		localStorage.setItem(
			"geonosis.preferences",
			JSON.stringify({ state: { theme: "neon", locale: "fr" }, version: 0 }),
		);
		await usePreferences.persist.rehydrate();
		expect(usePreferences.getState()).toMatchObject({
			theme: "system",
			locale: "fr",
		});
	});
});
