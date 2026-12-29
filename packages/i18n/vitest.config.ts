import {
	frontendPlugins,
	maxWorkers,
	reporters,
} from "@geonosis/vitest-config";
import { defineConfig } from "vitest/config";

export default defineConfig({
	plugins: frontendPlugins(),
	test: {
		include: ["tests/**/*.test.ts?(x)"],
		environment: "jsdom",
		maxWorkers,
		reporters: reporters("test"),
	},
});
