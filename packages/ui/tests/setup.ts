import "@testing-library/jest-dom/vitest";
import "../src/testing/jsdom-polyfills";
import { activateLocale } from "@geonosis/i18n/activate";
import { resetScopeCatalogForTests } from "@geonosis/ui/commands/types";
import {
	resetRenderingScheduler,
	resetUiModuleStores,
} from "@geonosis/ui/testing";
import { cleanup, configure } from "@testing-library/react";
import { afterEach } from "vitest";

// Activate `en` the way production does: every message resolves to
// the exact English source string, and Zod carries the same messages.
await activateLocale("en");

// A contended CI runner can take more than the default 1000ms for the
// first import of a lazy surface, such as the command palette dialog.
configure({ asyncUtilTimeout: 10000 });

afterEach(() => {
	cleanup();
	resetRenderingScheduler();
	resetUiModuleStores();
	// ``SCOPE_CATALOG`` is a module-scope ``Set`` — declared scopes
	// from one test file would otherwise leak into the next. Reset
	// centrally so individual test files don't have to remember.
	resetScopeCatalogForTests();
});
