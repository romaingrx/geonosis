import {
	frontendPlugins,
	maxWorkers,
	reporters,
} from "@geonosis/vitest-config";
import { defineConfig } from "vitest/config";

export default defineConfig({
	plugins: frontendPlugins(),
	test: {
		include: ["tests/**/*.test.{ts,tsx}"],
		environment: "jsdom",
		setupFiles: ["tests/setup.ts"],
		testTimeout: 15000,
		maxWorkers,
		reporters: reporters("test"),
	},
});
