import { definePlugin, defineRule } from "@oxlint/plugins";
import { keyName, memberName } from "./ast-names.ts";

const SEARCHES: ReadonlySet<string> = new Set([
	"querySelector",
	"querySelectorAll",
	"getElementById",
	"getElementsByClassName",
	"getElementsByName",
	"getElementsByTagName",
	"getElementsByTagNameNS",
	"elementFromPoint",
	"elementsFromPoint",
	"createTreeWalker",
	"evaluate",
]);

const MESSAGE =
	"Do not search the page for an element. A component reads its own element " +
	"through a ref, and a part gives its parent what it holds through a prop, " +
	"a context or a typed handle. An action that a key starts is a command of " +
	"@geonosis/ui/commands. `closest` is only for the target of an event. A search that no ref can replace carries " +
	"`oxlint-disable-next-line dom/no-element-search -- <reason>`.";

const noElementSearch = defineRule({
	meta: {
		type: "problem",
		docs: {
			description: "Disallow a search of the page for an element",
		},
	},
	create(context) {
		return {
			// Each use counts, not only a call: `const find = root.querySelector`.
			MemberExpression(node) {
				const name = memberName(node);
				if (name !== null && SEARCHES.has(name))
					context.report({ node, message: MESSAGE });
			},
			// `const { querySelector } = document`
			ObjectPattern(node) {
				for (const property of node.properties) {
					if (property.type !== "Property") continue;
					const name = keyName(property.key);
					if (name !== null && SEARCHES.has(name))
						context.report({ node: property, message: MESSAGE });
				}
			},
		};
	},
});

export default definePlugin({
	meta: { name: "dom" },
	rules: { "no-element-search": noElementSearch },
});
