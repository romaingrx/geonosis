import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { definePlugin } from "@oxlint/plugins";
import type { Context, Plugin } from "@oxlint/plugins";
import betterTailwind from "eslint-plugin-better-tailwindcss";

// The upstream rules resolve Tailwind and its `entryPoint` from the process
// directory, and so does a relative `cwd` option. A package script runs oxlint from each
// package, but prek and editors run it from the root, where Tailwind is not
// installed. There each rule turns itself off and only warns. This wrapper
// sets both options to absolute paths in `packages/ui`.
const UI_DIR = fileURLToPath(new URL("..", import.meta.url));
const ENTRY_POINT = fileURLToPath(
	new URL("../src/styles/globals.css", import.meta.url),
);

// Rule options pass through `extends`, but `settings` do not, so the wrapper
// gives this selector as an option too.
const CLASS_CONSTANTS = {
	extends: [
		{
			kind: "variable",
			name: "^[A-Z][A-Z0-9_]*_(CLASS|CLASSES|MOTION)$",
			match: [{ type: "strings" }, { type: "objectValues" }],
		},
	],
};

// Throws when Tailwind is missing, so the rules cannot turn themselves off.
createRequire(import.meta.url).resolve("tailwindcss/package.json");

type Rule = Plugin["rules"][string];

function withUiStylesheet(context: Context): Context {
	const [options] = context.options;
	const fixedOptions = [
		{
			...(typeof options === "object" && !Array.isArray(options) && options),
			cwd: UI_DIR,
			entryPoint: ENTRY_POINT,
			selectors: CLASS_CONSTANTS,
		},
	];
	return new Proxy(context, {
		get: (target, key): unknown =>
			key === "options" ? fixedOptions : Reflect.get(target, key, target),
	});
}

function wrap(name: string, rule: unknown): Rule {
	// oxlint-disable-next-line typescript/no-unsafe-type-assertion -- the upstream types name ESLint's context. oxlint gives the same shape at run time, but its types differ.
	const { meta, create } = rule as Rule;
	if (!create)
		throw new Error(
			`eslint-plugin-better-tailwindcss has no \`create\` for ${name}`,
		);
	return { meta, create: (context) => create(withUiStylesheet(context)) };
}

export default definePlugin({
	meta: { name: "tailwind-classes" },
	rules: Object.fromEntries(
		Object.entries(betterTailwind.rules).map(([name, rule]) => [
			name,
			wrap(name, rule),
		]),
	),
});
