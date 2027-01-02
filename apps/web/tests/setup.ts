import "@testing-library/jest-dom/vitest";
import "@geonosis/ui/testing/jsdom-polyfills";
import { activateLocale } from "@geonosis/i18n/activate";
import { resetToInitialState, resetUiModuleStores } from "@geonosis/ui/testing";
import { cleanup, configure } from "@testing-library/react";
import { afterEach } from "vitest";
import { useDraftsStore } from "../src/features/issues/answers/drafts";
import { usePreferences } from "../src/features/preferences/store";
import { useSidebarStore } from "../src/frame/sidebar-store";

await activateLocale("en");

// As in packages/ui: the first import of the lazy Markdown can take longer than 1000ms in CI.
configure({ asyncUtilTimeout: 10000 });

afterEach(() => {
	cleanup();
	resetUiModuleStores();
	resetToInitialState(useDraftsStore);
	resetToInitialState(usePreferences);
	resetToInitialState(useSidebarStore);
	localStorage.clear();
});
