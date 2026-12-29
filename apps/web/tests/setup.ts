import "@testing-library/jest-dom/vitest";
import "@geonosis/ui/testing/jsdom-polyfills";
import { activateLocale } from "@geonosis/i18n/activate";
import { resetUiModuleStores } from "@geonosis/ui/testing";
import { cleanup } from "@testing-library/react";
import { afterEach } from "vitest";

await activateLocale("en");

afterEach(() => {
	cleanup();
	resetUiModuleStores();
});
