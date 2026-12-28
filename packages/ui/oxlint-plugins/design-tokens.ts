import type { ESTree } from "@oxlint/plugins";
import { definePlugin, defineRule } from "@oxlint/plugins";
import { type ClassName, classesOf } from "./class-names.ts";

// Each rule here reports the classes that sit outside one design-system
// scale.

const DURATION_STEPS = new Set(["0", "100", "160", "240", "400"]);
const SIZED_CONTROLS = new Set(["Button", "SelectTrigger", "Toggle"]);
// The properties that a transition may animate: the compositor runs the
// first group, and the color group repaints without a layout.
const TRANSITION_PROPERTIES = new Set([
	"opacity",
	"transform",
	"translate",
	"scale",
	"rotate",
	"filter",
	"color",
	"background-color",
	"border-color",
	"outline-color",
	"text-decoration-color",
	"fill",
	"stroke",
]);
const DELETED_EASES = new Set(["ease-in", "ease-in-out"]);

const COLOR_UTILITY =
	"(bg|text|border(-[xytrblse]|-b[se])?|ring|ring-offset|inset-ring|fill|stroke|from|via|to|shadow|inset-shadow|drop-shadow|text-shadow|outline|decoration|accent|caret|divide|placeholder)";
const STOCK_HUE =
	"(slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose)";
const RAW_COLOR_UTILITY = new RegExp(
	`^(${COLOR_UTILITY}-\\[|\\[[a-z-]*color:)(#|(rgb|hsl|oklch|oklab|lab|lch|color|color-mix|light-dark)a?\\()`,
);
/** A hex color, or a color function. Digits alone can be an issue number. */
const RAW_COLOR_VALUE =
	/^#(?=.*[a-f]|.{6})([\da-f]{3,4}|[\da-f]{6}|[\da-f]{8})$|(^|[\s(,])((rgb|hsl|oklch|oklab|lab|lch)a?|color|color-mix)\(/i;
/** A hex color anywhere, for a value that sets a color. */
const HEX = /#[\da-f]{3,8}\b/i;
const COLOR_PROPERTY =
	/color|background|fill|stroke|shadow|border|outline|^--/i;
const COLOR_ATTRIBUTE = /color$|^fill$|^stroke$/i;
const STOCK_PALETTE = new RegExp(
	`^${COLOR_UTILITY}-(white|black|${STOCK_HUE}-\\d{2,3})(/\\d{1,3})?$`,
);
const RADIUS = /^rounded(-(?:[trblse]|tl|tr|bl|br|ss|se|es|ee))?(?:-(.+))?$/;
const RADIUS_STEPS = new Set([
	"sm",
	"md",
	"lg",
	"xl",
	"full",
	"none",
	"inherit",
]);
const FAINT_RING =
	/^((ring|inset-ring|outline)-([\w-]+|\[[^\]]+\]|\([^)]+\))|border-(sidebar-)?ring)\//;
/** The edge of a surface at rest. It shows no state, so it can be faint. */
const SURFACE_EDGE = /^ring-(border|foreground)\//;
const SHADOW = /^(inset-|drop-|text-)?shadow(-|$)/;
const RAW_HEIGHT = /^(h|size)-(\d|\[)/;
const ARBITRARY_SPACING =
	/^-?(([mp]|scroll-[mp])[trblxyse]?|gap(-[xy])?|space-[xy]|inset(-[xyse])?|top|right|bottom|left|start|end)-\[-?(\d*\.)?\d+(px|r?em)\]$/;

interface ClassRule {
	description: string;
	offends: (cls: ClassName) => boolean;
	message: (cls: ClassName) => string;
	/** Tests a string that holds a CSS value and not classes. */
	offendsValue?: (value: string, setsColor: boolean) => boolean;
}

/** Whether a string is the value of a color, as `{ color: "#123" }`. */
function setsColor(node: ESTree.Node): boolean {
	const { parent } = node;
	switch (parent?.type) {
		case "ConditionalExpression":
		case "LogicalExpression":
		case "JSXExpressionContainer":
			return setsColor(parent);
		case "Property": {
			const { key } = parent;
			if (key.type === "Identifier") return COLOR_PROPERTY.test(key.name);
			return key.type === "Literal" && COLOR_PROPERTY.test(String(key.value));
		}
		case "JSXAttribute":
			return (
				parent.name.type === "JSXIdentifier" &&
				COLOR_ATTRIBUTE.test(parent.name.name)
			);
		default:
			return false;
	}
}

/** Whether a string is a text for a person: `title="..."`, or an error. */
function isPlainText({ parent }: ESTree.Node): boolean {
	if (parent?.type === "NewExpression")
		return (
			parent.callee.type === "Identifier" &&
			parent.callee.name.endsWith("Error")
		);
	return (
		parent?.type === "JSXAttribute" &&
		parent.name.type === "JSXIdentifier" &&
		!/class/i.test(parent.name.name)
	);
}

/** Whether a template is a translated text, as t`...`. */
function isTranslated(node: ESTree.TemplateLiteral): boolean {
	const { parent } = node;
	return (
		parent.type === "TaggedTemplateExpression" &&
		parent.tag.type === "Identifier" &&
		["t", "msg"].includes(parent.tag.name)
	);
}

/** A rule that reports every offending class in every string of the file. */
function classRule({ description, offends, message, offendsValue }: ClassRule) {
	return defineRule({
		meta: { type: "problem", docs: { description } },
		create(context) {
			const inspect = (node: ESTree.Node, text: string) => {
				for (const cls of classesOf(text)) {
					if (offends(cls))
						context.report({ node, message: `${message(cls)}.` });
				}
			};
			return {
				Literal(node) {
					if (typeof node.value !== "string") return;
					if (offendsValue?.(node.value, setsColor(node)))
						context.report({
							node,
							message: `${message({ raw: node.value, utility: node.value })}.`,
						});
					else if (!isPlainText(node)) inspect(node, node.value);
				},
				TemplateLiteral(node) {
					if (isTranslated(node)) return;
					for (const quasi of node.quasis) {
						inspect(quasi, quasi.value.cooked ?? quasi.value.raw);
					}
				},
			};
		},
	});
}

const CLASS_RULES: Record<string, ClassRule> = {
	"duration-scale": {
		description: "Use a duration token: 0, 100, 160, 240 or 400",
		offends: ({ utility }) => {
			const step = /^duration-(\d+|\[.*\])$/.exec(utility)?.[1];
			return step !== undefined && !DURATION_STEPS.has(step);
		},
		message: ({ raw }) =>
			`\`${raw}\` is off the motion scale. Use duration-0, -100, -160, -240 or -400`,
	},
	"no-transition-all": {
		description: "Transition named properties, never `all`",
		offends: ({ utility }) => utility === "transition-all",
		message: () =>
			"`transition-all` animates layout. Name the properties: transition-colors, transition-[opacity,scale], ...",
	},
	"compositor-transitions": {
		description:
			"Transition only opacity, transforms, filters and colors, never layout or shadows",
		offends: ({ utility }) => {
			if (utility === "transition-shadow") return true;
			const list = /^transition-\[(.*)\]$/.exec(utility)?.[1];
			return (
				list?.split(",").some((name) => !TRANSITION_PROPERTIES.has(name)) ===
				true
			);
		},
		message: ({ raw }) =>
			`\`${raw}\` animates a layout or shadow property. Animate opacity, a transform or a color, or let the change happen at once`,
	},
	"ease-scale": {
		description: "Use ease-out, ease-standard or ease-linear",
		offends: ({ utility }) =>
			DELETED_EASES.has(utility) ||
			utility.startsWith("ease-[") ||
			utility.startsWith("ease-("),
		message: ({ raw }) =>
			`\`${raw}\` is off the easing scale. Use ease-out for an element that enters or leaves, ease-standard for an element that moves on screen, ease-linear for a loop`,
	},
	"no-raw-color": {
		description: "Reference a color token, never a raw color",
		offends: ({ utility }) => RAW_COLOR_UTILITY.test(utility),
		offendsValue: (value, isColor) =>
			RAW_COLOR_VALUE.test(value) || (isColor && HEX.test(value)),
		message: ({ raw }) =>
			`\`${raw}\` is a raw color. Reference a token; raw values live only in brand.css`,
	},
	"no-stock-palette": {
		description: "Use a color role, not the stock Tailwind palette",
		offends: ({ utility }) => STOCK_PALETTE.test(utility),
		message: ({ raw }) =>
			`\`${raw}\` is the stock Tailwind palette. Use a role of theme.css, such as bg-card, or a tone of lib/tone.ts`,
	},
	"no-arbitrary-z": {
		description: "Use the z-index scale, never an arbitrary value",
		offends: ({ utility }) => utility.startsWith("z-["),
		message: ({ raw }) =>
			`\`${raw}\` escapes the z-index scale. Use z-10 ... z-50; z-50 is the top layer (dialogs, sheets, the capture overlay)`,
	},
	"no-arbitrary-spacing": {
		description: "Use the spacing scale, never an arbitrary length",
		offends: ({ utility }) => ARBITRARY_SPACING.test(utility),
		message: ({ raw }) =>
			`\`${raw}\` is off the spacing scale. Use a spacing step, such as mt-3 or gap-1`,
	},
	"shadow-scale": {
		description: "Only a floating window has a shadow",
		offends: ({ utility }) =>
			SHADOW.test(utility) && utility !== "shadow-float",
		message: ({ raw }) =>
			`\`${raw}\` is not a shadow of the design. Use shadow-float for a floating window, and a border elsewhere`,
	},
	"radius-scale": {
		description: "Use the radius of a control, an inset box or a window",
		offends: ({ utility }) => {
			const step = RADIUS.exec(utility);
			return step !== null && !RADIUS_STEPS.has(step[2] ?? "");
		},
		message: ({ raw }) =>
			`\`${raw}\` is off the radius scale. Use rounded-md for a control or a row, rounded-lg for an inset box, rounded-xl for a window, rounded-sm inside a control`,
	},
	"opaque-ring": {
		description:
			"Keep a ring that shows a state opaque, so that it reaches 3:1",
		offends: ({ raw, utility }) =>
			FAINT_RING.test(utility) && !SURFACE_EDGE.test(raw),
		message: ({ raw }) =>
			`\`${raw}\` makes the ring faint. Use the color without an opacity`,
	},
	"no-brand-value": {
		description: "Use a role of theme.css, never a value of brand.css",
		offends: ({ utility }) => utility.includes("--brand-"),
		message: ({ raw }) =>
			`\`${raw}\` skips theme.css. Use the role, such as bg-card or text-muted-foreground`,
	},
};

/** The element name when `node` is the `className="..."` of a sized control. */
function sizedControlOf(node: ESTree.JSXAttribute): string | null {
	if (node.name.type !== "JSXIdentifier" || node.name.name !== "className")
		return null;
	const element = node.parent;
	if (
		element.type !== "JSXOpeningElement" ||
		element.name.type !== "JSXIdentifier"
	)
		return null;
	return SIZED_CONTROLS.has(element.name.name) ? element.name.name : null;
}

const controlSize = defineRule({
	meta: {
		type: "problem",
		docs: {
			description:
				"Size a control through its `size` prop, not a raw height class",
		},
	},
	create(context) {
		return {
			JSXAttribute(node) {
				const control = sizedControlOf(node);
				const value = node.value;
				if (
					control === null ||
					value?.type !== "Literal" ||
					typeof value.value !== "string"
				)
					return;
				for (const cls of classesOf(value.value)) {
					if (!RAW_HEIGHT.test(cls.utility)) continue;
					context.report({
						node: value,
						message: `\`${cls.raw}\` on <${control}> bypasses the density scale. Use size="sm" | "default" | "lg".`,
					});
				}
			},
		};
	},
});

export default definePlugin({
	meta: { name: "design-tokens" },
	rules: {
		...Object.fromEntries(
			Object.entries(CLASS_RULES).map(([name, rule]) => [
				name,
				classRule(rule),
			]),
		),
		"control-size": controlSize,
	},
});
