import "@testing-library/jest-dom/vitest";
import "@geonosis/ui/testing/jsdom-polyfills";
import { activateLocale } from "@geonosis/i18n/activate";
import { resetToInitialState, resetUiModuleStores } from "@geonosis/ui/testing";
import { cleanup, configure } from "@testing-library/react";
import { afterEach } from "vitest";
import { usePreferences } from "../src/features/preferences/store";
import { useSidebarStore } from "../src/frame/sidebar-store";

await activateLocale("en");

// A busy CI runner can take more than the default 1000 ms for the first
// import of a lazy part, such as the Markdown.
configure({ asyncUtilTimeout: 10_000 });

afterEach(() => {
	cleanup();
	resetUiModuleStores();
	resetToInitialState(usePreferences);
	resetToInitialState(useSidebarStore);
	localStorage.clear();
});
