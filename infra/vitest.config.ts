import { maxWorkers, reporters } from "@geonosis/vitest-config";
import { defineConfig } from "vitest/config";

export default defineConfig({
	test: {
		include: ["*/tests/**/*.test.ts"],
		maxWorkers,
		reporters: reporters("infra"),
	},
});
