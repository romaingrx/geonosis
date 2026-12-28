import { definePlugin, defineRule } from "@oxlint/plugins";
import { importedName, keyName, ReactNamespaces } from "./ast-names.ts";

// `no-restricted-imports` cannot hold this rule. It misses `React.useEffect`
// on a namespace import, and each package override replaces its list.

const EFFECT_HOOKS: ReadonlySet<string> = new Set([
	"useEffect",
	"useLayoutEffect",
	"useInsertionEffect",
]);

const MESSAGE =
	"Do not call an effect hook directly. Derive the value in render, act in " +
	"the event handler, or call a hook from @geonosis/ui/hooks. An effect that " +
	"syncs React with a system outside React carries " +
	"`oxlint-disable-next-line effects/no-direct-effect -- <reason>`. See " +
	".agents/skills/react-best-practices/references/no-use-effect.md.";

const noDirectEffect = defineRule({
	meta: {
		type: "problem",
		docs: {
			description: "Disallow direct calls to the React effect hooks",
		},
	},
	create(context) {
		const hooks = new Set<string>();
		const namespaces = new ReactNamespaces();
		return {
			ImportDeclaration(node) {
				namespaces.add(node);
				if (node.source.value !== "react") return;
				for (const specifier of node.specifiers) {
					if (
						specifier.type === "ImportSpecifier" &&
						EFFECT_HOOKS.has(importedName(specifier))
					)
						hooks.add(specifier.local.name);
				}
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
					if (
						name !== null &&
						EFFECT_HOOKS.has(name) &&
						property.value.type === "Identifier"
					)
						hooks.add(property.value.name);
				}
			},
			CallExpression(node) {
				const callee = node.callee;
				const direct = callee.type === "Identifier" && hooks.has(callee.name);
				const name = namespaces.member(callee);
				const viaNamespace = name !== null && EFFECT_HOOKS.has(name);
				if (direct || viaNamespace)
					context.report({ node: callee, message: MESSAGE });
			},
		};
	},
});

export default definePlugin({
	meta: { name: "effects" },
	rules: { "no-direct-effect": noDirectEffect },
});
