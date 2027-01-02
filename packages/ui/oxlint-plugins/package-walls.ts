import { posix } from "node:path";
import { definePlugin, defineRule } from "@oxlint/plugins";
import { moduleSources } from "./module-sources.ts";

const PACKAGE = /^(?<root>.*\/(?:apps|packages)\/[^/]+)\//;
const LIBRARY_SOURCE = /\/packages\/(?<name>[^/]+)\/src\//;
const PLUGIN_FILE = "packages/ui/oxlint-plugins/package-walls.ts";

/** What the source of each package may import. */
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
	[
		"auth",
		[
			"@geonosis/api",
			"@geonosis/logic",
			"@geonosis/ui",
			"@lingui/react",
			"@tanstack/react-query",
			"@tanstack/react-router",
			"react",
		],
	],
]);

/** `ui` has its own wall in tiers.ts, and `vitest-config` is no product code. */
const WITHOUT_LIST: ReadonlySet<string> = new Set(["ui", "vitest-config"]);

function packageName(specifier: string): string {
	return specifier
		.split("/")
		.slice(0, specifier.startsWith("@") ? 2 : 1)
		.join("/");
}

function refusal(own: string, name: string): string {
	return name === `@geonosis/${own}`
		? "Inside a package, import through a relative path."
		: `\`packages/${own}\` must not import \`${name}\`. Code that needs it ` +
				`belongs in a package above. The lists are in ${PLUGIN_FILE}.`;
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
		const { name: own } = LIBRARY_SOURCE.exec(filename)?.groups ?? {};
		if (own === undefined || WITHOUT_LIST.has(own)) return {};
		const allowed = ALLOWED.get(own);
		if (allowed === undefined) {
			return {
				Program(node) {
					context.report({
						node,
						message:
							`\`packages/${own}\` has no list of what it may import. ` +
							`Add one to ALLOWED in ${PLUGIN_FILE}.`,
					});
				},
			};
		}
		return moduleSources((source, specifier) => {
			const name = packageName(specifier);
			if (specifier.startsWith(".") || allowed.includes(name)) return;
			context.report({ node: source, message: refusal(own, name) });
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
