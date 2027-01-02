import { posix } from "node:path";
import { definePlugin, defineRule, type ESTree } from "@oxlint/plugins";
import { moduleSources } from "./module-sources.ts";

// The layers of apps/web/src. `no-restricted-imports` cannot say these rules:
// the same path is right from one folder and wrong from another.

const SRC = /^(.*\/apps\/web\/src)\//;
const EXTENSION = /\.[cm]?[jt]sx?$/;
/** Such as `./icon.svg?url`. */
const VITE_QUERY = /\?.*$/;
const PLUGIN_FILE = "packages/ui/oxlint-plugins/layers.ts";

/** Level of each top-level entry of `src/`. */
const LEVELS: ReadonlyMap<string, number> = new Map([
	["router-context", 1],
	["query-client", 1],
	["use-api-client", 1],
	["same-page", 1],
	["styles.css", 1],
	["commands", 2],
	["components", 3],
	["features", 4],
	["frame", 5],
	["routes", 6],
	["routeTree.gen", 6],
	["router", 6],
	["app", 6],
	["main", 6],
]);

/** The features, from the lowest to the highest. */
const FEATURE_ORDER: readonly string[] = [
	"preferences",
	"session",
	"maps",
	"documents",
	"comments",
	"goals",
	"issues",
	"waiting",
];

/** The path of a file from `src/`, without its extension. */
function fromSrc(filename: string): string | null {
	const normalized = filename.replaceAll("\\", "/");
	const src = SRC.exec(normalized)?.[1];
	if (src === undefined) return null;
	return posix.relative(src, normalized).replace(EXTENSION, "");
}

/** The path from `src/` that an import names, or null outside `src/`. */
function target(filename: string, specifier: string): string | null {
	if (!specifier.startsWith(".")) return null;
	const folder = posix.dirname(filename.replaceAll("\\", "/"));
	return fromSrc(posix.join(folder, specifier.replace(VITE_QUERY, "")));
}

function topOf(path: string): string {
	return path.split("/")[0] ?? "";
}

function unknownLevel(path: string): string {
	return (
		`\`src/${topOf(path)}\` is in no level. Add it to LEVELS in ` +
		`${PLUGIN_FILE}.`
	);
}

const levels = defineRule({
	meta: {
		type: "problem",
		docs: { description: "Disallow imports from a higher level of apps/web" },
	},
	create(context) {
		const fromPath = fromSrc(context.filename);
		if (fromPath === null) return {};
		const from = topOf(fromPath);
		const fromLevel = LEVELS.get(from);
		if (fromLevel === undefined) {
			return {
				Program(node) {
					context.report({ node, message: unknownLevel(fromPath) });
				},
			};
		}
		return moduleSources((source, specifier) => {
			const toPath = target(context.filename, specifier);
			if (toPath === null) return;
			const to = topOf(toPath);
			const toLevel = LEVELS.get(to);
			if (toLevel === undefined) {
				context.report({ node: source, message: unknownLevel(toPath) });
				return;
			}
			if (toLevel <= fromLevel) return;
			context.report({
				node: source,
				message:
					`\`${from}\` (level ${fromLevel}) must not import \`${to}\` ` +
					`(level ${toLevel}). Move the shared code down, or pass it in as ` +
					"a prop.",
			});
		});
	},
});

/** The feature of a path from `src/`, or null outside `features/`. */
function featureOf(path: string): string | null {
	const [top, feature] = path.split("/");
	return top === "features" && feature !== undefined ? feature : null;
}

function unorderedFeature(feature: string): string {
	return (
		`The feature \`${feature}\` has no place in FEATURE_ORDER in ` +
		`${PLUGIN_FILE}. Add it above every feature that it imports.`
	);
}

/** Why the feature `own` must not import `toPath`, or null when it may. */
function featureViolation(own: string, toPath: string): string | null {
	const other = featureOf(toPath);
	if (other === null) return null;
	const isEmbeds = toPath === `features/${other}/embeds`;
	if (other === own) {
		return isEmbeds
			? "`embeds.ts` is for the other features. Import the file itself."
			: null;
	}
	if (!isEmbeds) {
		return (
			`Import the feature \`${other}\` only through its \`embeds.ts\`, ` +
			"or move the shared part to `components/`."
		);
	}
	const place = FEATURE_ORDER.indexOf(other);
	if (place === -1) return unorderedFeature(other);
	if (place < FEATURE_ORDER.indexOf(own)) return null;
	return (
		`The feature \`${own}\` must not import \`${other}\`, which is above it ` +
		`in FEATURE_ORDER in ${PLUGIN_FILE}.`
	);
}

const featureOrder = defineRule({
	meta: {
		type: "problem",
		docs: {
			description: "Allow a feature to import only the embeds of a lower one",
		},
	},
	create(context) {
		const fromPath = fromSrc(context.filename);
		const own = fromPath === null ? null : featureOf(fromPath);
		if (fromPath === null || own === null) return {};
		if (!FEATURE_ORDER.includes(own)) {
			return {
				Program(node) {
					context.report({ node, message: unorderedFeature(own) });
				},
			};
		}
		return moduleSources((source, specifier) => {
			const toPath = target(context.filename, specifier);
			const message = toPath === null ? null : featureViolation(own, toPath);
			if (message !== null) context.report({ node: source, message });
		});
	},
});

const BY_TYPE: ReadonlySet<string> = new Set([
	"components",
	"hooks",
	"lib",
	"schemas",
]);

const featureFolders = defineRule({
	meta: {
		type: "problem",
		docs: { description: "Disallow folders by type inside a feature" },
	},
	create(context) {
		const fromPath = fromSrc(context.filename);
		if (fromPath === null || featureOf(fromPath) === null) return {};
		const folders = fromPath.split("/").slice(2, -1);
		const folder = folders.find((name) => BY_TYPE.has(name));
		if (folder === undefined) return {};
		return {
			Program(node) {
				context.report({
					node,
					message:
						`Do not group the files of a feature by type in \`${folder}/\`. ` +
						"Put each file beside the code that uses it, or in a folder " +
						"named after its concept.",
				});
			},
		};
	},
});

/** What `components/` makes for every page, by the part of `ui` that it is made from. */
const SURFACES: ReadonlyMap<string, string> = new Map([
	["@geonosis/ui/breadcrumb", "Page"],
	["@geonosis/ui/components/load-more", "NextPage"],
	["@geonosis/ui/patterns/entity-list-layout", "ListPage"],
]);

const LIST_PARTS: ReadonlySet<string> = new Set(["DataList", "useRecordTable"]);

const sharedSurfaces = defineRule({
	meta: {
		type: "problem",
		docs: { description: "Disallow a second copy of a shared surface" },
	},
	create(context) {
		const fromPath = fromSrc(context.filename);
		if (fromPath === null || topOf(fromPath) === "components") return {};
		const refuse = (node: ESTree.Node, name: string) =>
			context.report({
				node,
				message:
					`Use \`${name}\` of \`src/components/\`, so that every page changes ` +
					"with it.",
			});
		return {
			ImportDeclaration(node) {
				const surface = SURFACES.get(node.source.value);
				if (surface !== undefined) refuse(node.source, surface);
				if (node.source.value !== "@geonosis/ui/data-table") return;
				for (const part of node.specifiers) {
					if (
						part.type === "ImportSpecifier" &&
						part.imported.type === "Identifier" &&
						LIST_PARTS.has(part.imported.name)
					) {
						refuse(part, "EntityList");
					}
				}
			},
		};
	},
});

export default definePlugin({
	meta: { name: "layers" },
	rules: {
		levels,
		"feature-order": featureOrder,
		"feature-folders": featureFolders,
		"shared-surfaces": sharedSurfaces,
	},
});
