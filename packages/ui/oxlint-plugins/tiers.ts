import { posix } from "node:path";
import type { ESTree } from "@oxlint/plugins";
import { definePlugin, defineRule } from "@oxlint/plugins";
import { importedName, ReactNamespaces } from "./ast-names.ts";

// A file in packages/ui/src imports only from its own tier or a lower one, and
// the subsystems never import each other. Each entry of `components/` and
// `patterns/` is a folder, never a loose file. `no-restricted-imports` cannot
// say this: the same specifier is right from one folder and wrong from another.

const SRC = /^(.*[\\/]packages[\\/]ui[\\/]src)[\\/]/;

const SUBSYSTEM_TIER = 4;

/** Tier of each top-level entry of `src/`. */
const TIERS: Readonly<Record<string, number>> = {
	ui: 1,
	lib: 1,
	icons: 1,
	hooks: 1,
	styles: 1,
	constants: 1,
	colors: 1,
	value: 1,
	components: 2,
	patterns: 3,
	commands: SUBSYSTEM_TIER,
	"data-table": SUBSYSTEM_TIER,
	forms: SUBSYSTEM_TIER,
	// Roots: they compose everything, and nothing imports them.
	providers: 5,
	testing: 5,
};

/** Folders whose entries are concept folders, each with an `index.ts`. */
const CONCEPT_PARENTS: ReadonlySet<string> = new Set([
	"components",
	"patterns",
]);

interface Location {
	folder: string;
	tier: number;
}

const EXTENSION = /\.[cm]?[jt]sx?$/;

function locate(pathFromSrc: string): Location | null {
	const [head = "", sub = ""] = pathFromSrc.split("/");
	const name = head.replace(EXTENSION, "");
	const tier = TIERS[name];
	if (tier === undefined) return null;
	const folder = CONCEPT_PARENTS.has(name)
		? `${name}/${sub.replace(EXTENSION, "")}`
		: name;
	return { folder, tier };
}

function isLooseFile(pathFromSrc: string): boolean {
	const parts = pathFromSrc.split("/");
	return parts.length === 2 && CONCEPT_PARENTS.has(parts[0] ?? "");
}

function looseFile(pathFromSrc: string): string {
	const [parent = ""] = pathFromSrc.split("/");
	return (
		`\`src/${pathFromSrc}\` is a loose file. Move it into its own folder ` +
		`\`${parent}/<name>/\` with an \`index.ts\`.`
	);
}

function unknownFolder(pathFromSrc: string): string {
	return (
		`\`src/${pathFromSrc}\` is in no tier. Add its top-level folder to ` +
		"TIERS in packages/ui/oxlint-plugins/tiers.ts."
	);
}

function violation(from: Location, to: Location): string | null {
	if (to.tier > from.tier) {
		return (
			`\`${from.folder}\` (tier ${from.tier}) must not import ` +
			`\`${to.folder}\` (tier ${to.tier}). Import only from the same tier ` +
			"or a lower one. Move the shared code down, or pass it in as a prop."
		);
	}
	if (
		from.tier === SUBSYSTEM_TIER &&
		to.tier === SUBSYSTEM_TIER &&
		from.folder !== to.folder
	) {
		return `\`${from.folder}\` and \`${to.folder}\` must not import each other.`;
	}
	return null;
}

/**
 * The packages that ui never imports, each with the way around it. A config
 * override can turn `no-restricted-imports` off, and that rule does not read
 * `import("...")` types.
 */
const REFUSED_PACKAGES: Readonly<Record<string, string>> = {
	"@geonosis/api": "Take the data as a prop.",
	"@geonosis/logic": "Take the data as a prop.",
	"@geonosis/web": "An app imports ui, never the reverse.",
	"@tanstack/react-query": "Take the data and the callbacks as props.",
	"@tanstack/react-router":
		"Take an href, a callback or a render prop, and let the app navigate.",
};

function refusedPackage(specifier: string): string | null {
	const name = specifier.split("/").slice(0, 2).join("/");
	const advice = REFUSED_PACKAGES[name];
	return advice === undefined
		? null
		: `@geonosis/ui must not import \`${name}\`. ${advice}`;
}

const SELF_IMPORT = /^@geonosis\/ui(\/|$)/;

function selfImport(specifier: string): string {
	return (
		`\`${specifier}\` skips the tier check. Inside packages/ui/src, ` +
		"import through a relative path."
	);
}

function outsideSrc(specifier: string): string {
	return `\`${specifier}\` is outside packages/ui/src. Keep imports inside src/.`;
}

// `export ... from` carries a null source when it re-exports a local binding.
type ModuleSourceHolder =
	| ESTree.ImportDeclaration
	| ESTree.ExportNamedDeclaration
	| ESTree.ExportAllDeclaration
	| ESTree.TSImportType;

function staticSpecifier(source: ESTree.Expression): string | null {
	if (source.type === "Literal") {
		return typeof source.value === "string" ? source.value : null;
	}
	if (source.type === "TemplateLiteral" && source.expressions.length === 0) {
		return source.quasis[0]?.value.cooked ?? null;
	}
	return null;
}

/** The path of a file from `packages/ui/src`, or null outside it. */
function fromSrc(filename: string): string | null {
	const normalized = filename.replaceAll("\\", "/");
	const src = SRC.exec(normalized)?.[1];
	return src === undefined ? null : posix.relative(src, normalized);
}

const tiers = defineRule({
	meta: {
		type: "problem",
		docs: {
			description:
				"Disallow imports from a higher tier or from the packages above @geonosis/ui",
		},
	},
	create(context) {
		const fromPath = fromSrc(context.filename);
		if (fromPath === null) return {};
		const from = locate(fromPath);
		if (from === null || isLooseFile(fromPath)) {
			const message =
				from === null ? unknownFolder(fromPath) : looseFile(fromPath);
			return {
				Program(node) {
					context.report({ node, message });
				},
			};
		}

		const check = (source: ESTree.Node, specifier: string) => {
			if (SELF_IMPORT.test(specifier)) {
				context.report({ node: source, message: selfImport(specifier) });
				return;
			}
			if (!specifier.startsWith(".")) {
				const message = refusedPackage(specifier);
				if (message !== null) context.report({ node: source, message });
				return;
			}
			const toPath = posix.join(posix.dirname(fromPath), specifier);
			if (toPath.startsWith("..")) {
				context.report({ node: source, message: outsideSrc(specifier) });
				return;
			}
			const to = locate(toPath);
			const message = to === null ? unknownFolder(toPath) : violation(from, to);
			if (message !== null) context.report({ node: source, message });
		};
		// Type-only imports count too: they couple the tiers the same way.
		const checkDeclaration = (node: ModuleSourceHolder) => {
			if (node.source !== null) check(node.source, node.source.value);
		};

		return {
			ImportDeclaration: checkDeclaration,
			ExportNamedDeclaration: checkDeclaration,
			ExportAllDeclaration: checkDeclaration,
			TSImportType: checkDeclaration,
			// A computed specifier cannot be resolved statically.
			ImportExpression(node) {
				const specifier = staticSpecifier(node.source);
				if (specifier !== null) check(node.source, specifier);
			},
		};
	},
});

const HOOK = /^use([A-Z]|$)/;

function stateful(verb: string, hook: string): string {
	return (
		`\`value\` holds no state, so it must not ${verb} \`${hook}\`. ` +
		"Put a part that needs a hook in components/."
	);
}

const noHooksInValue = defineRule({
	meta: {
		type: "problem",
		docs: {
			description:
				"Disallow React hooks in the value/ primitives of @geonosis/ui",
		},
	},
	create(context) {
		const fromPath = fromSrc(context.filename);
		if (fromPath === null || locate(fromPath)?.folder !== "value") return {};
		const namespaces = new ReactNamespaces();
		return {
			ImportDeclaration(node) {
				namespaces.add(node);
				if (node.source.value !== "react") return;
				for (const specifier of node.specifiers) {
					if (specifier.type !== "ImportSpecifier") continue;
					const name = importedName(specifier);
					if (HOOK.test(name))
						context.report({
							node: specifier,
							message: stateful("import", name),
						});
				}
			},
			CallExpression(node) {
				const name =
					node.callee.type === "Identifier"
						? node.callee.name
						: namespaces.member(node.callee);
				if (name !== null && HOOK.test(name))
					context.report({ node, message: stateful("call", name) });
			},
		};
	},
});

export default definePlugin({
	meta: { name: "ui-tiers" },
	rules: { tiers, "no-hooks-in-value": noHooksInValue },
});
