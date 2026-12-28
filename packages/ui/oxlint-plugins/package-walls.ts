import { posix } from "node:path";
import { definePlugin, defineRule, type ESTree } from "@oxlint/plugins";

// A relative path into another package skips its `package.json`, so no other
// check sees the dependency.

const PACKAGE = /^(.*\/packages\/[^/]+)\//;

type ModuleSourceHolder =
	| ESTree.ImportDeclaration
	| ESTree.ExportNamedDeclaration
	| ESTree.ExportAllDeclaration
	| ESTree.ImportExpression
	| ESTree.TSImportType;

const MESSAGE =
	"This path leaves its package. Import the other package by its name, and " +
	"list it in the dependencies.";

const noRelativeEscape = defineRule({
	meta: {
		type: "problem",
		docs: {
			description: "Disallow a relative import that leaves its package",
		},
	},
	create(context) {
		const filename = context.filename.replaceAll("\\", "/");
		const root = PACKAGE.exec(filename)?.[1];
		if (root === undefined) return {};
		const check = (source: ESTree.Node | null) => {
			if (source?.type !== "Literal" || typeof source.value !== "string")
				return;
			if (!source.value.startsWith(".")) return;
			const target = posix.join(posix.dirname(filename), source.value);
			if (!target.startsWith(`${root}/`))
				context.report({ node: source, message: MESSAGE });
		};
		const checkSource = (node: ModuleSourceHolder) => {
			check(node.source);
		};
		return {
			ImportDeclaration: checkSource,
			ExportNamedDeclaration: checkSource,
			ExportAllDeclaration: checkSource,
			ImportExpression: checkSource,
			TSImportType: checkSource,
		};
	},
});

export default definePlugin({
	meta: { name: "package-walls" },
	rules: { "no-relative-escape": noRelativeEscape },
});
