import { definePlugin, defineRule, type ESTree } from "@oxlint/plugins";
import { keyName, memberName } from "./ast-names.ts";

const ON_MUTATE_MESSAGE =
	"Do not write an `onMutate`. Use a shared mutation helper, such as " +
	"useEntityMutation, useRemoveMutation or useListRowPatch, which owns the " +
	"optimistic update and its rollback.";

const ERROR_TYPE_MESSAGE =
	"Do not read or destructure `.body.type` inline. Use a guard of " +
	"@geonosis/logic/errors (packages/logic/src/errors), such as " +
	"isValidationError or isConflictError.";

const FETCH_MESSAGE =
	"Do not call `fetch` or `XMLHttpRequest` directly. Read the API through the queries and " +
	"requests of @geonosis/logic. A component of @geonosis/ui takes its data as a prop.";

const REQUEST_GLOBALS: ReadonlySet<string> = new Set([
	"fetch",
	"XMLHttpRequest",
]);

const GLOBAL_OBJECTS: ReadonlySet<string> = new Set([
	"window",
	"globalThis",
	"self",
]);

function unchained(node: ESTree.Node): ESTree.Node {
	return node.type === "ChainExpression" ? node.expression : node;
}

/** True for `x.body`, with or without optional chaining. */
function isBody(node: ESTree.Node): boolean {
	const expression = unchained(node);
	return (
		expression.type === "MemberExpression" && memberName(expression) === "body"
	);
}

function isGlobalObject(node: ESTree.Node | null): boolean {
	return node?.type === "Identifier" && GLOBAL_OBJECTS.has(node.name);
}

type ObjectPatternNode = ESTree.ObjectPattern | ESTree.ObjectAssignmentTarget;

type PatternProperty = ESTree.BindingProperty | ESTree.AssignmentTargetProperty;

/** The property of `pattern` with the key `key`, if one exists. */
function propertyOf(
	pattern: ObjectPatternNode,
	key: string,
): PatternProperty | null {
	for (const property of pattern.properties) {
		if (
			property.type === "Property" &&
			!property.computed &&
			keyName(property.key) === key
		)
			return property;
	}
	return null;
}

/** The object pattern of `node`, also when it carries a default value. */
function objectPattern(node: ESTree.Node): ObjectPatternNode | null {
	const pattern = node.type === "AssignmentPattern" ? node.left : node;
	return pattern.type === "ObjectPattern" ? pattern : null;
}

const noOnMutate = defineRule({
	meta: {
		type: "problem",
		docs: {
			description:
				"Disallow a hand-written `onMutate` outside the shared mutation helpers",
		},
	},
	create(context) {
		return {
			Property(node) {
				if (node.computed || keyName(node.key) !== "onMutate") return;
				if (node.parent.type === "ObjectPattern") return;
				context.report({ node: node.key, message: ON_MUTATE_MESSAGE });
			},
		};
	},
});

const noInlineErrorType = defineRule({
	meta: {
		type: "problem",
		docs: {
			description:
				"Disallow an inline read of `.body.type` outside the error guards",
		},
	},
	create(context) {
		const report = (node: ESTree.Node | null) => {
			if (node !== null) context.report({ node, message: ERROR_TYPE_MESSAGE });
		};
		// `const { type } = err.body`, `({ type } = err.body)` and
		// `function f({ type } = err.body)`.
		const checkDestructure = (target: ESTree.Node, source: ESTree.Node) => {
			if (target.type === "ObjectPattern" && isBody(source))
				report(propertyOf(target, "type"));
		};
		return {
			MemberExpression(node) {
				if (memberName(node) === "type" && isBody(node.object)) report(node);
			},
			VariableDeclarator(node) {
				if (node.init !== null) checkDestructure(node.id, node.init);
			},
			AssignmentExpression(node) {
				checkDestructure(node.left, node.right);
			},
			AssignmentPattern(node) {
				checkDestructure(node.left, node.right);
			},
			// `const { body: { type } } = err`
			ObjectPattern(node) {
				const body = propertyOf(node, "body");
				const pattern = body === null ? null : objectPattern(body.value);
				if (pattern !== null) report(propertyOf(pattern, "type"));
			},
		};
	},
});

const noRawFetch = defineRule({
	meta: {
		type: "problem",
		docs: {
			description:
				"Disallow the request globals outside the data layer of @geonosis/logic",
		},
	},
	create(context) {
		return {
			// No config declares `fetch` as a global, so a reference that
			// resolves to no variable is the global.
			Program() {
				const { globalScope } = context.sourceCode.scopeManager;
				if (globalScope === null)
					throw new Error("oxlint gave the program no global scope.");
				for (const reference of globalScope.through)
					if (REQUEST_GLOBALS.has(reference.identifier.name))
						context.report({
							node: reference.identifier,
							message: FETCH_MESSAGE,
						});
			},
			MemberExpression(node) {
				if (
					isGlobalObject(node.object) &&
					REQUEST_GLOBALS.has(memberName(node) ?? "")
				)
					context.report({ node, message: FETCH_MESSAGE });
			},
			// `const { fetch: load } = window`
			VariableDeclarator(node) {
				const { id, init } = node;
				if (id.type !== "ObjectPattern" || !isGlobalObject(init)) return;
				for (const name of REQUEST_GLOBALS) {
					const property = propertyOf(id, name);
					if (property !== null)
						context.report({ node: property, message: FETCH_MESSAGE });
				}
			},
		};
	},
});

export default definePlugin({
	meta: { name: "data-layer" },
	rules: {
		"no-on-mutate": noOnMutate,
		"no-inline-error-type": noInlineErrorType,
		"no-raw-fetch": noRawFetch,
	},
});
