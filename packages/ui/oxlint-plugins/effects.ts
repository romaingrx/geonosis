import { definePlugin, defineRule, type ESTree } from "@oxlint/plugins";
import { importedName, keyName, ReactNamespaces } from "./ast-names.ts";

// `no-restricted-imports` cannot hold this rule. It misses `React.useEffect`
// on a namespace import, and each package override replaces its list.

const EFFECT_HOOKS: ReadonlySet<string> = new Set([
	"useEffect",
	"useLayoutEffect",
	"useInsertionEffect",
]);

const MESSAGE =
	"Do not use an effect hook directly. Derive the value in render, act in " +
	"the event handler, or call a hook from @geonosis/ui/hooks. An effect that " +
	"syncs React with a system outside React carries " +
	"`oxlint-disable-next-line effects/no-direct-effect -- <reason>`. See " +
	".agents/skills/react-best-practices/references/no-use-effect.md.";

const noDirectEffect = defineRule({
	meta: {
		type: "problem",
		docs: {
			description: "Disallow direct uses of the React effect hooks",
		},
	},
	create(context) {
		const namespaces = new ReactNamespaces();
		const report = (node: ESTree.Node) => {
			context.report({ node, message: MESSAGE });
		};
		return {
			ImportDeclaration(node) {
				namespaces.add(node);
				if (node.source.value !== "react") return;
				for (const specifier of node.specifiers) {
					if (
						specifier.type !== "ImportSpecifier" ||
						!EFFECT_HOOKS.has(importedName(specifier))
					)
						continue;
					// Each use counts, not only a call: `const run = useEffect`.
					for (const variable of context.sourceCode.getDeclaredVariables(
						specifier,
					))
						for (const { identifier } of variable.references)
							report(identifier);
				}
			},
			// `export { useEffect as run } from "react"`
			ExportNamedDeclaration(node) {
				if (node.source?.value !== "react") return;
				for (const specifier of node.specifiers) {
					const { local } = specifier;
					const name = local.type === "Literal" ? local.value : local.name;
					if (EFFECT_HOOKS.has(name)) report(specifier);
				}
			},
			ExportAllDeclaration(node) {
				if (node.source.value === "react") report(node);
			},
			// `const { useEffect } = React`
			VariableDeclarator(node) {
				if (
					node.id.type !== "ObjectPattern" ||
					node.init?.type !== "Identifier" ||
					!namespaces.has(node.init.name)
				)
					return;
				for (const property of node.id.properties) {
					if (property.type !== "Property") continue;
					const name = keyName(property.key);
					if (name !== null && EFFECT_HOOKS.has(name)) report(property);
				}
			},
			MemberExpression(node) {
				const name = namespaces.member(node);
				if (name !== null && EFFECT_HOOKS.has(name)) report(node);
			},
		};
	},
});

export default definePlugin({
	meta: { name: "effects" },
	rules: { "no-direct-effect": noDirectEffect },
});
