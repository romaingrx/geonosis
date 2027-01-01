import { posix } from "node:path";
import { definePlugin, defineRule } from "@oxlint/plugins";
import { moduleSources } from "./module-sources.ts";

const PACKAGE =
	/^(?<root>.*\/(?:apps|packages)\/(?<name>[^/]+))\/(?<src>src\/)?/;

/**
 * What the source of each package may import. `packages/ui` has its own wall in
 * tiers.ts.
 */
const ALLOWED: ReadonlyMap<string, readonly string[]> = new Map([
	["contracts", []],
	["i18n", ["@lingui/core", "zod"]],
	["api", ["msw", "vitest", "zod"]],
	[
		"logic",
		[
			"@geonosis/api",
			"@geonosis/contracts",
			"@geonosis/i18n",
			"@lingui/core",
			"@tanstack/react-query",
			"react-hook-form",
			"zod",
		],
	],
]);

function packageName(specifier: string): string {
	return specifier
		.split("/")
		.slice(0, specifier.startsWith("@") ? 2 : 1)
		.join("/");
}

const allowedImports = defineRule({
	meta: {
		type: "problem",
		docs: {
			description: "Disallow an import that is not on the list of its package",
		},
	},
	create(context) {
		const filename = context.filename.replaceAll("\\", "/");
		const { name: own = "", src } = PACKAGE.exec(filename)?.groups ?? {};
		const allowed = ALLOWED.get(own);
		if (allowed === undefined || src === undefined) return {};
		return moduleSources((source, specifier) => {
			const name = packageName(specifier);
			if (specifier.startsWith(".") || allowed.includes(name)) return;
			context.report({
				node: source,
				message:
					`\`packages/${own}\` must not import \`${name}\`. Code that needs ` +
					"it belongs in a package above. The lists are in " +
					"packages/ui/oxlint-plugins/package-walls.ts.",
			});
		});
	},
});

// A relative path into another package skips its `package.json`, so no other
// check sees the dependency.
const noRelativeEscape = defineRule({
	meta: {
		type: "problem",
		docs: {
			description: "Disallow a relative import that leaves its package",
		},
	},
	create(context) {
		const filename = context.filename.replaceAll("\\", "/");
		const { root } = PACKAGE.exec(filename)?.groups ?? {};
		if (root === undefined) return {};
		return moduleSources((source, specifier) => {
			if (!specifier.startsWith(".")) return;
			const target = posix.join(posix.dirname(filename), specifier);
			if (target.startsWith(`${root}/`)) return;
			context.report({
				node: source,
				message:
					"This path leaves its package. Import the other package by its " +
					"name, and list it in the dependencies.",
			});
		});
	},
});

export default definePlugin({
	meta: { name: "package-walls" },
	rules: {
		"allowed-imports": allowedImports,
		"no-relative-escape": noRelativeEscape,
	},
});
