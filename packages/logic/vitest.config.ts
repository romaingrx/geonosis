import {
	frontendPlugins,
	maxWorkers,
	reporters,
} from "@geonosis/vitest-config";
import { defineConfig } from "vitest/config";

export default defineConfig({
	plugins: frontendPlugins(),
	test: {
		include: ["tests/**/*.test.ts"],
		environment: "node",
		setupFiles: ["tests/setup.ts"],
		maxWorkers,
		reporters: reporters("test"),
	},
});
