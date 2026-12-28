import { RuleTester } from "oxlint/plugins-dev";
import { describe, it } from "vitest";
import plugin from "../../oxlint-plugins/effects";

RuleTester.describe = describe;
RuleTester.it = it;

const tester = new RuleTester({
	languageOptions: { parserOptions: { lang: "tsx" } },
});

const rule = plugin.rules["no-direct-effect"];
if (!rule) throw new Error("plugin does not export no-direct-effect");

const effect = { message: /Do not use an effect hook directly/ };

tester.run("no-direct-effect", rule, {
	valid: [
		{
			name: "useEffectEvent",
			code: 'import { useEffectEvent } from "react"; useEffectEvent(f);',
		},
		{
			name: "a named hook",
			code: 'import { useMountEffect } from "@geonosis/ui/hooks/use-mount-effect"; useMountEffect(f);',
		},
		{
			name: "a useEffect that is not React's",
			code: 'import { useEffect } from "./effects"; useEffect(f);',
		},
		{
			name: "a re-export of another hook",
			code: 'export { useState } from "react";',
		},
		{
			name: "another hook on the React namespace",
			code: 'import * as React from "react"; React.useState(0);',
		},
	],
	invalid: [
		{
			name: "useEffect",
			code: 'import { useEffect } from "react"; useEffect(f, []);',
			errors: [effect],
		},
		{
			name: "useLayoutEffect",
			code: 'import { useLayoutEffect } from "react"; useLayoutEffect(f);',
			errors: [effect],
		},
		{
			name: "an alias",
			code: 'import { useEffect as run } from "react"; run(f);',
			errors: [effect],
		},
		{
			name: "a namespace import",
			code: 'import * as React from "react"; React.useEffect(f);',
			errors: [effect],
		},
		{
			name: "a default import",
			code: 'import React from "react"; React.useInsertionEffect(f);',
			errors: [effect],
		},
		{
			name: "a computed member",
			code: 'import * as React from "react"; React["useEffect"](f);',
			errors: [effect],
		},
		{
			name: "a second name",
			code: 'import { useEffect } from "react"; const useRun = useEffect; useRun(f);',
			errors: [effect],
		},
		{
			name: "a second name for a member",
			code: 'import * as React from "react"; const run = React.useEffect; run(f);',
			errors: [effect],
		},
		{
			name: "an export of the import",
			code: 'import { useEffect } from "react"; export { useEffect as run };',
			errors: [effect],
		},
		{
			name: "a re-export",
			code: 'export { useEffect as run } from "react";',
			errors: [effect],
		},
		{
			name: "a re-export of everything",
			code: 'export * from "react";',
			errors: [effect],
		},
		{
			name: "a destructured namespace",
			code: 'import * as React from "react"; const { useEffect: run } = React; run(f);',
			errors: [effect],
		},
	],
});
