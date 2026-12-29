import { globSync, readFileSync } from "node:fs";
import { availableParallelism } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { lingui } from "@lingui/vite-plugin";
import babel, { type RolldownBabelPreset } from "@rolldown/plugin-babel";
import { reactCompilerPreset } from "@vitejs/plugin-react";
import reactCompiler from "babel-plugin-react-compiler";
import type { PluginOption } from "vite";

// By default Vitest keeps one core free. CI runs one project at a time, so it
// gives the project every core.
export const maxWorkers = process.env["CI"]
	? availableParallelism()
	: undefined;

// The default reporter stays on for an AI agent too: the one that Vitest picks
// for an agent hides why a test failed. In CI, each run also writes the time of
// each test, so `name` must be unique in the project.
type Reporter =
	| ["default" | "github-actions", Record<string, never>]
	| ["json", { outputFile: string }];
export const reporters = (name: string): Reporter[] =>
	process.env["CI"]
		? [
				["default", {}],
				["github-actions", {}],
				["json", { outputFile: `test-reports/${name}.json` }],
			]
		: [["default", {}]];

const OWN_MOCKS = /\bvi\.(mock|doMock|stubGlobal|resetModules)\(/;

/**
 * The two Vitest projects of a suite. The test files of `pattern` share one
 * module graph in each worker, so a worker loads each module once. A file
 * that mocks a module or a global, or loads the modules again, changes that
 * graph, so it runs isolated.
 * Vitest adds the `include` of the config to the `include` of each project,
 * so the config must not set one.
 */
export function isolationProjects(root: string, pattern: string) {
	const files = globSync(pattern, { cwd: root });
	const mocking = new Set(
		files.filter((file) =>
			OWN_MOCKS.test(readFileSync(join(root, file), "utf8")),
		),
	);
	return [
		{
			test: {
				name: "shared",
				include: files.filter((file) => !mocking.has(file)),
				isolate: false,
			},
		},
		{
			test: { name: "isolated", include: [...mocking] },
		},
	];
}

// The react-day-picker locales import the date-fns barrels, about 1000 files.
// Without the optimizer, each test file loads them again. `via` names the
// workspace package that depends on react-day-picker.
export function dayPickerDeps(via?: string) {
	const prefix = via === undefined ? "" : `${via} > `;
	return {
		optimizer: {
			client: {
				enabled: true,
				include: [
					"react-day-picker",
					"react-day-picker/locale/en-US",
					"react-day-picker/locale/fr",
				].map((id) => `${prefix}${id}`),
			},
		},
	};
}

/**
 * The React Compiler as a preset of `@rolldown/plugin-babel`, for the build
 * and for each test project, so tests run the code that ships. The build
 * fails on a component or a hook that the compiler cannot compile.
 *
 * Babel resolves a plugin name from the working directory of each project,
 * so the preset passes the imported plugin and not its name.
 */
function reactCompilerBabelPreset(): RolldownBabelPreset {
	return {
		...reactCompilerPreset(),
		preset: () => ({
			plugins: [
				[
					reactCompiler,
					{
						panicThreshold: "all_errors",
						// A `"use no memo"` directive does not skip a component or a hook.
						ignoreUseNoForget: true,
						// The Lingui macros import `useLingui` as `_useLingui`. Without
						// this pattern, the compiler does not see that call as a hook,
						// and skips a hook whose only other code is plain values.
						environment: { hookPattern: "^_?(use[A-Z0-9].*)" },
					},
				],
			],
		}),
	};
}

// The Lingui plugin finds the Lingui config from the working directory of each
// project, so every consumer receives this one path.
const linguiConfigPath = fileURLToPath(
	new URL("../../i18n/lingui.config.ts", import.meta.url),
);

// The web app compiles the workspace packages from their sources. Vite appends
// `?v=` and `?t=` to module ids in dev mode, so the pattern accepts a query.
const workspaceSources =
	/(apps\/web|packages\/(ui|logic|i18n))\/src\/.*\.[jt]sx?(?:$|\?)/;

/**
 * The Lingui catalogs and macros, followed by the React Compiler. The build
 * and every test project use this one pipeline.
 */
export function frontendPlugins(): PluginOption[] {
	return [
		lingui({
			configPath: linguiConfigPath,
			failOnMissing: true,
			failOnCompileError: true,
			macroTransform: true,
		}),
		babel({
			presets: [reactCompilerBabelPreset()],
			include: [workspaceSources],
		}),
	];
}
