import type { ESTree } from "@oxlint/plugins";
import { definePlugin, defineRule } from "@oxlint/plugins";
import { type ClassName, classesOf } from "./class-names.ts";

// Each rule here reports the classes that sit outside one design-system
// scale.

const DURATION_STEPS = new Set(["0", "100", "160", "240", "400"]);
const DELETED_SHADOWS = new Set([
	"shadow-2xs",
	"shadow-xs",
	"shadow-xl",
	"shadow-2xl",
]);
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
	"(bg|text|border|ring|fill|stroke|from|via|to|shadow|outline|decoration|accent|caret|divide|placeholder)";
const STOCK_HUE =
	"(slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose)";
const HEX_UTILITY = new RegExp(`^${COLOR_UTILITY}-\\[#[0-9a-fA-F]{3,8}\\]`);
const BARE_HEX = /^#[0-9a-fA-F]{6}([0-9a-fA-F]{2})?$/;
const STOCK_PALETTE = new RegExp(
	`^${COLOR_UTILITY}-${STOCK_HUE}-\\d{2,3}(/\\d{1,3})?$`,
);
const RAW_HEIGHT = /^(h|size)-(\d|\[)/;
const ARBITRARY_SPACING =
	/^-?(([mp]|scroll-[mp])[trblxyse]?|gap(-[xy])?|space-[xy]|inset(-[xyse])?|top|right|bottom|left|start|end)-\[-?(\d*\.)?\d+(px|r?em)\]$/;

interface ClassRule {
	description: string;
	offends: (cls: ClassName) => boolean;
	message: (cls: ClassName) => string;
}

/** A rule that reports every offending class in every string of the file. */
function classRule({ description, offends, message }: ClassRule) {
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
					if (typeof node.value === "string") inspect(node, node.value);
				},
				TemplateLiteral(node) {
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
	"no-raw-hex": {
		description: "Reference a color token, never a hex value",
		offends: ({ utility }) =>
			HEX_UTILITY.test(utility) || BARE_HEX.test(utility),
		message: ({ raw }) =>
			`\`${raw}\` is a raw hex color. Reference a token; hand-picked values live only in brand.css and globals.css`,
	},
	"no-stock-palette": {
		description:
			"Use the semantic and tag tokens, not the stock Tailwind palette",
		offends: ({ utility }) => STOCK_PALETTE.test(utility),
		message: ({ raw }) =>
			`\`${raw}\` is the stock Tailwind palette. Use a status token or a tag tone from lib/tone.ts`,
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
		description: "Use the three elevation shadows",
		offends: ({ utility }) => DELETED_SHADOWS.has(utility),
		message: ({ raw }) =>
			`\`${raw}\` produces no CSS: theme.css deletes that token. Use shadow-sm, shadow-md or shadow-lg`,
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
