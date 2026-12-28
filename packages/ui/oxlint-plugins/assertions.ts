import { definePlugin, defineRule, type ESTree } from "@oxlint/plugins";

const MESSAGE =
	"Do not assert through `never` or `unknown`. Give the code a type that " +
	"the checker can follow, for example a generic over the kind with a " +
	"mapped handler type. A boundary that no type can describe carries " +
	"`oxlint-disable-next-line assertions/no-escape-assertion -- <reason>`.";

type Assertion = Extract<
	ESTree.Node,
	{ type: "TSAsExpression" | "TSTypeAssertion" }
>;

function isAssertion(node: ESTree.Node): node is Assertion {
	return node.type === "TSAsExpression" || node.type === "TSTypeAssertion";
}

const noEscapeAssertion = defineRule({
	meta: {
		type: "problem",
		docs: {
			description: "Disallow `as never` and `as unknown as T` assertions",
		},
	},
	create(context) {
		function check(node: Assertion) {
			const escapes =
				node.typeAnnotation.type === "TSNeverKeyword" ||
				(node.typeAnnotation.type !== "TSUnknownKeyword" &&
					isAssertion(node.expression) &&
					node.expression.typeAnnotation.type === "TSUnknownKeyword");
			if (escapes) context.report({ node, message: MESSAGE });
		}
		return { TSAsExpression: check, TSTypeAssertion: check };
	},
});

export default definePlugin({
	meta: { name: "assertions" },
	rules: { "no-escape-assertion": noEscapeAssertion },
});
