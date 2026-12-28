import type { ESTree } from "@oxlint/plugins";
import { definePlugin, defineRule } from "@oxlint/plugins";
import { keyName } from "./ast-names.ts";
import { classesOf } from "./class-names.ts";

const PLACEHOLDERS = new Set(["—", "–", "-", "--", "N/A", "n/a", "NA"]);

const FAKE_EMPTY_MESSAGE = (text: string) =>
	`"${text}" is a placeholder for a missing value. Render <NoValue /> from @geonosis/ui/value.`;

function isPlaceholder(node: ESTree.Node): node is ESTree.StringLiteral {
	return (
		node.type === "Literal" &&
		typeof node.value === "string" &&
		PLACEHOLDERS.has(node.value)
	);
}

function isBlank(child: ESTree.Node): boolean {
	return (
		(child.type === "JSXText" && child.value.trim() === "") ||
		(child.type === "JSXExpressionContainer" &&
			child.expression.type === "JSXEmptyExpression")
	);
}

type JSXParent = ESTree.JSXElement | ESTree.JSXFragment;

function isJSXParent(node: ESTree.Node | null | undefined): node is JSXParent {
	return node?.type === "JSXElement" || node?.type === "JSXFragment";
}

function hasOtherContent(parent: JSXParent, node: ESTree.Node): boolean {
	return parent.children.some((child) => child !== node && !isBlank(child));
}

function isAriaHidden(element: ESTree.JSXElement): boolean {
	return element.openingElement.attributes.some((attribute) => {
		if (
			attribute.type !== "JSXAttribute" ||
			attribute.name.type !== "JSXIdentifier" ||
			attribute.name.name !== "aria-hidden"
		)
			return false;
		const value = attribute.value;
		if (value === null) return true;
		if (value.type === "Literal") return value.value === "true";
		return (
			value.type === "JSXExpressionContainer" &&
			value.expression.type === "Literal" &&
			(value.expression.value === true || value.expression.value === "true")
		);
	});
}

// A separator sits between two values. A placeholder after a label only
// (`<dt>Name</dt><dd>—</dd>`) is still a missing value.
function sitsBetweenValues(element: ESTree.JSXElement): boolean {
	const parent = element.parent;
	if (!isJSXParent(parent)) return false;
	const index = parent.children.indexOf(element);
	return (
		parent.children.slice(0, index).some((child) => !isBlank(child)) &&
		parent.children.slice(index + 1).some((child) => !isBlank(child))
	);
}

/**
 * True when the placeholder child `node` is the whole visible content of a
 * value: it has no other content beside it, and its element is not hidden from
 * assistive technology and does not separate two values.
 */
function isWholeValue(parent: JSXParent, node: ESTree.Node): boolean {
	if (hasOtherContent(parent, node)) return false;
	if (parent.type === "JSXFragment") return true;
	return !isAriaHidden(parent) && !sitsBetweenValues(parent);
}

// oxlint matches a disable comment only to a report that fits on the next
// line. A text node can span lines, so the report goes on the opening tag.
function openingTag(parent: JSXParent): ESTree.Node {
	return parent.type === "JSXElement"
		? parent.openingElement.name
		: parent.openingFragment;
}

/**
 * True when the value of `node` reaches a JSX expression container. Only a
 * conditional branch and the right side of `&&`, `??` or `||` pass the value
 * on.
 */
function isRendered(node: ESTree.Node): boolean {
	let child = node;
	let parent = node.parent;
	while (parent) {
		switch (parent.type) {
			case "JSXExpressionContainer":
				return true;
			case "ParenthesizedExpression":
				break;
			case "LogicalExpression":
				if (parent.right !== child) return false;
				break;
			case "ConditionalExpression":
				if (parent.test === child) return false;
				break;
			default:
				return false;
		}
		child = parent;
		parent = parent.parent;
	}
	return false;
}

const noFakeEmptyValue = defineRule({
	meta: {
		type: "problem",
		docs: {
			description:
				"Render <NoValue /> for a missing value, never a placeholder string",
		},
	},
	create(context) {
		return {
			JSXText(node) {
				const text = node.value.trim();
				const parent = node.parent;
				if (
					PLACEHOLDERS.has(text) &&
					isJSXParent(parent) &&
					isWholeValue(parent, node)
				)
					context.report({
						node: openingTag(parent),
						message: FAKE_EMPTY_MESSAGE(text),
					});
			},
			Literal(node) {
				if (!isPlaceholder(node)) return;
				const container = node.parent;
				const parent =
					container.type === "JSXExpressionContainer" ? container.parent : null;
				const reported = isJSXParent(parent)
					? isWholeValue(parent, container)
					: isRendered(node);
				if (reported)
					context.report({ node, message: FAKE_EMPTY_MESSAGE(node.value) });
			},
		};
	},
});

const LOCALE_DATE_METHODS = new Set([
	"toLocaleDateString",
	"toLocaleTimeString",
]);
const INTL_DATE_FORMATTERS = new Set(["DateTimeFormat", "RelativeTimeFormat"]);

const LOCAL_DATE_MESSAGE =
	"Format a date only through the shared value components: <Time>, <DateValue> or a display factory.";

function isIntlDateFormatter(callee: ESTree.Node): boolean {
	return (
		callee.type === "MemberExpression" &&
		callee.object.type === "Identifier" &&
		callee.object.name === "Intl" &&
		callee.property.type === "Identifier" &&
		INTL_DATE_FORMATTERS.has(callee.property.name)
	);
}

// `Intl.DateTimeFormat().resolvedOptions()` reads the system time zone. It
// formats no date.
function readsOptionsOnly(node: ESTree.Node): boolean {
	const parent = node.parent;
	return (
		parent?.type === "MemberExpression" &&
		parent.object === node &&
		parent.property.type === "Identifier" &&
		parent.property.name === "resolvedOptions"
	);
}

const noLocalDateFormat = defineRule({
	meta: {
		type: "problem",
		docs: {
			description: "Format dates only through the shared value components",
		},
	},
	create(context) {
		const report = (node: ESTree.Node) =>
			context.report({ node, message: LOCAL_DATE_MESSAGE });
		const checkIntl = (node: ESTree.CallExpression | ESTree.NewExpression) => {
			if (isIntlDateFormatter(node.callee) && !readsOptionsOnly(node))
				report(node);
		};
		return {
			CallExpression(node) {
				const callee = node.callee;
				if (
					callee.type === "MemberExpression" &&
					callee.property.type === "Identifier" &&
					LOCALE_DATE_METHODS.has(callee.property.name)
				)
					report(node);
				else checkIntl(node);
			},
			NewExpression: checkIntl,
		};
	},
});

const RAW_HEADING = /^h[1-6]$/;
const SCALE_STEP = /^text-(xs|sm|base|lg|xl|[2-9]xl|title)(\/\S+)?$/;
const ARBITRARY_SIZE =
	/^text-(\[(length:[^\]]+|[\d.]+(px|r?em|vw|vh|vmin|vmax|%|pt|pc|ch|ex|lh|rlh))\]|\(length:[^)]+\))(\/\S+)?$/;
const FONT_WEIGHT =
	/^font-(thin|extralight|light|normal|medium|semibold|bold|extrabold|black)$/;
const STYLE_PROPERTIES = new Set(["fontSize", "lineHeight", "fontWeight"]);
const LINGUI_MACROS = new Set([
	"t",
	"msg",
	"plural",
	"select",
	"selectOrdinal",
	"defineMessage",
]);

const RECIPES =
	"Render <Text> or <Heading>, or compose textVariants or headingVariants from lib/typography.ts.";

const headingMessage = (tag: string) =>
	`${tag} is a raw heading. Render <Heading size="..."> from @geonosis/ui/components/heading. The nesting sets its level.`;

/** True when a variant (`data-pressed:`, `[&_strong]:`) scopes the class to
 *  a state or a descendant that a recipe cannot express. */
function hasVariant(raw: string, utility: string): boolean {
	return raw.replaceAll(/^!|!$/g, "") !== utility;
}

function isLinguiMacro(node: ESTree.Node): boolean {
	return node.type === "Identifier" && LINGUI_MACROS.has(node.name);
}

/** True when `node` is a message of a Lingui macro: copy, which can name a
 *  class without setting one. */
function isCopy(node: ESTree.Node): boolean {
	let parent = node.parent;
	while (
		parent?.type === "Property" ||
		parent?.type === "ObjectExpression" ||
		parent?.type === "TemplateLiteral"
	)
		parent = parent.parent;
	if (parent?.type === "TaggedTemplateExpression")
		return isLinguiMacro(parent.tag);
	return parent?.type === "CallExpression" && isLinguiMacro(parent.callee);
}

/** The properties of a `style={{ ... }}` object that set type. */
function typeStyleProperties(node: ESTree.JSXAttribute): ESTree.Node[] {
	const value = node.value;
	if (
		node.name.type !== "JSXIdentifier" ||
		node.name.name !== "style" ||
		value?.type !== "JSXExpressionContainer" ||
		value.expression.type !== "ObjectExpression"
	)
		return [];
	return value.expression.properties.filter((property) => {
		const name = property.type === "Property" ? keyName(property.key) : null;
		return name !== null && STYLE_PROPERTIES.has(name);
	});
}

const noRawTypography = defineRule({
	meta: {
		type: "problem",
		docs: {
			description:
				"Set type through <Heading>, <Text> or the typography recipes, never a raw heading, a size, line-height or weight class, or an inline style",
		},
	},
	create(context) {
		const inspect = (node: ESTree.Node, text: string) => {
			for (const { raw, utility } of classesOf(text)) {
				if (SCALE_STEP.test(utility) || ARBITRARY_SIZE.test(utility))
					context.report({
						node,
						message: `\`${raw}\` sets a font size outside the type scale. ${RECIPES}`,
					});
				else if (utility.startsWith("leading-"))
					context.report({
						node,
						message: `\`${raw}\` sets a line height outside the type scale. Pass \`leading\` to <Text> or textVariants.`,
					});
				else if (FONT_WEIGHT.test(utility) && !hasVariant(raw, utility))
					context.report({
						node,
						message: `\`${raw}\` sets a weight outside the type recipes. Pass \`weight\` to <Text> or textVariants.`,
					});
			}
		};
		return {
			JSXOpeningElement(node) {
				const name = node.name;
				if (name.type === "JSXIdentifier" && RAW_HEADING.test(name.name))
					context.report({
						node: name,
						message: headingMessage(`<${name.name}>`),
					});
			},
			JSXAttribute(node) {
				for (const property of typeStyleProperties(node))
					context.report({
						node: property,
						message: `An inline style sets type outside the type scale. ${RECIPES}`,
					});
			},
			Literal(node) {
				if (typeof node.value !== "string" || isCopy(node)) return;
				if (
					RAW_HEADING.test(node.value) &&
					node.parent.type !== "TSLiteralType"
				)
					context.report({
						node,
						message: headingMessage(`"${node.value}"`),
					});
				else inspect(node, node.value);
			},
			TemplateLiteral(node) {
				if (isCopy(node)) return;
				const [head, tail] = node.quasis;
				if (
					node.quasis.length === 2 &&
					head?.value.raw === "h" &&
					tail?.value.raw === ""
				)
					context.report({
						node,
						message: headingMessage("`h${...}`"),
					});
				for (const quasi of node.quasis)
					inspect(quasi, quasi.value.cooked ?? quasi.value.raw);
			},
		};
	},
});

const LAYOUT_DISPLAY = new Set(["flex", "grid", "inline-flex", "inline-grid"]);
const BLOCK_ELEMENTS = new Set([
	"div",
	"ul",
	"ol",
	"table",
	"details",
	"pre",
	"form",
	"section",
	"header",
	"footer",
	"nav",
	"p",
]);

const LEAF =
	"<Text> holds one run of text. Render a plain element with textVariants from lib/typography.ts in its class list.";

function isText(element: ESTree.JSXElement): boolean {
	const name = element.openingElement.name;
	return name.type === "JSXIdentifier" && name.name === "Text";
}

function classAttribute(
	element: ESTree.JSXElement,
): ESTree.JSXAttribute | null {
	for (const attribute of element.openingElement.attributes)
		if (
			attribute.type === "JSXAttribute" &&
			attribute.name.type === "JSXIdentifier" &&
			attribute.name.name === "className"
		)
			return attribute;
	return null;
}

/** The string literals and template parts under `node`: the classes that a
 *  `className` value can name. */
function classStrings(
	node: ESTree.Node,
): { node: ESTree.Node; text: string }[] {
	const found: { node: ESTree.Node; text: string }[] = [];
	const visit = (current: ESTree.Node) => {
		if (current.type === "Literal") {
			if (typeof current.value === "string")
				found.push({ node: current, text: current.value });
			return;
		}
		if (current.type === "TemplateElement") {
			found.push({
				node: current,
				text: current.value.cooked ?? current.value.raw,
			});
			return;
		}
		for (const [key, value] of Object.entries(current)) {
			if (key === "parent") continue;
			for (const child of Array.isArray(value) ? value : [value])
				if (child && typeof child === "object" && "type" in child)
					// oxlint-disable-next-line typescript/no-unsafe-type-assertion -- each value with a `type` in a node is a node.
					visit(child as ESTree.Node);
		}
	};
	visit(node);
	return found;
}

/** The JSX elements that `child` puts directly into its parent: through a
 *  fragment, a conditional branch, or the right side of `&&`, `??`, `||`. */
function renderedElements(child: ESTree.Node): ESTree.JSXElement[] {
	switch (child.type) {
		case "JSXElement":
			return [child];
		case "JSXFragment":
			return child.children.flatMap(renderedElements);
		case "JSXExpressionContainer":
			return renderedElements(child.expression);
		case "ConditionalExpression":
			return [
				...renderedElements(child.consequent),
				...renderedElements(child.alternate),
			];
		case "LogicalExpression":
			return renderedElements(child.right);
		case "ParenthesizedExpression":
			return renderedElements(child.expression);
		default:
			return [];
	}
}

const textIsALeaf = defineRule({
	meta: {
		type: "problem",
		docs: {
			description:
				"Keep <Text> a run of text: no flex or grid class and no block child",
		},
	},
	create(context) {
		return {
			JSXElement(node) {
				if (!isText(node)) return;
				const attribute = classAttribute(node);
				if (attribute?.value)
					for (const { node: literal, text } of classStrings(attribute.value))
						for (const { raw, utility } of classesOf(text))
							if (LAYOUT_DISPLAY.has(utility))
								context.report({
									node: literal,
									message: `\`${raw}\` makes <Text> a layout box. ${LEAF}`,
								});
				for (const element of node.children.flatMap(renderedElements)) {
					const name = element.openingElement.name;
					if (name.type === "JSXIdentifier" && BLOCK_ELEMENTS.has(name.name))
						context.report({
							node: name,
							message: `<${name.name}> is a block inside <Text>. ${LEAF}`,
						});
				}
			},
		};
	},
});

const useIconButton = defineRule({
	meta: {
		type: "problem",
		docs: {
			description:
				"Render an icon-only button with a tooltip as <IconButton>, not by hand",
		},
	},
	create(context) {
		return {
			'JSXElement[openingElement.name.name="TooltipTrigger"] :matches(JSXOpeningElement[name.name="Button"] > JSXAttribute[name.name="size"], CallExpression[callee.name="buttonVariants"]) Literal[value=/^icon/]'(
				node: ESTree.StringLiteral,
			) {
				context.report({
					node,
					message:
						"This is an icon button with a tooltip. Render <IconButton label> from @geonosis/ui/components/icon-button.",
				});
			},
		};
	},
});

export default definePlugin({
	meta: { name: "composition" },
	rules: {
		"no-fake-empty-value": noFakeEmptyValue,
		"no-local-date-format": noLocalDateFormat,
		"no-raw-typography": noRawTypography,
		"text-is-a-leaf": textIsALeaf,
		"use-icon-button": useIconButton,
	},
});
