import { defineConfig } from "@lingui/cli";
import { formatter } from "@lingui/format-po";

/**
 * Single frontend catalog per locale, covering every macro-using
 * workspace package. The web app consumes package sources directly, so
 * one catalog keeps extraction a single `lingui extract` pass.
 * `@lingui/vite-plugin` compiles the `.po` files at build and test time.
 */
export default defineConfig({
	locales: ["en", "fr"],
	sourceLocale: "en",
	// `lineNumbers: false` keeps origins (file paths) but drops the line
	// numbers, so unrelated edits above a message don't churn the
	// committed catalogs `messages:check` compares.
	format: formatter({ lineNumbers: false }),
	catalogs: [
		{
			path: "<rootDir>/src/locales/{locale}",
			include: [
				"<rootDir>/src",
				"<rootDir>/../../apps/web/src",
				"<rootDir>/../../packages/auth/src",
				"<rootDir>/../../packages/ui/src",
				"<rootDir>/../../packages/logic/src",
			],
			exclude: [
				"**/node_modules/**",
				"**/*.test.*",
				"**/*.gen.*",
				"**/locales/**",
			],
		},
	],
});
