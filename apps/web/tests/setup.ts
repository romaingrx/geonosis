import "@testing-library/jest-dom/vitest";
import "@geonosis/ui/testing/jsdom-polyfills";
import { activateLocale } from "@geonosis/i18n/activate";
import { resetToInitialState, resetUiModuleStores } from "@geonosis/ui/testing";
import { cleanup } from "@testing-library/react";
import { afterEach } from "vitest";
import { usePreferences } from "../src/features/preferences/store";
import { useSidebarStore } from "../src/frame/sidebar-store";

await activateLocale("en");

afterEach(() => {
	cleanup();
	resetUiModuleStores();
	resetToInitialState(usePreferences);
	resetToInitialState(useSidebarStore);
	localStorage.clear();
});
