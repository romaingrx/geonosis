import {
	dayPickerDeps,
	frontendPlugins,
	isolationProjects,
	maxWorkers,
	reporters,
} from "@geonosis/vitest-config";
import { defineConfig } from "vitest/config";

export default defineConfig({
	plugins: frontendPlugins(),
	test: {
		environment: "jsdom",
		setupFiles: ["tests/setup.ts"],
		// The interactive `data-table-filter` cases routinely run in
		// ~300ms locally but spike past 5s on shared CI runners (Base UI
		// popover + user-event timers). 15s gives headroom against CI
		// jitter without masking real hangs.
		testTimeout: 15000,
		maxWorkers,
		projects: isolationProjects(
			import.meta.dirname,
			"tests/**/*.test.{ts,tsx}",
		),
		reporters: reporters("test"),
		deps: dayPickerDeps(),
	},
});
