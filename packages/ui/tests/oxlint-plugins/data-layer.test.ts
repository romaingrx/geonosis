import { RuleTester } from "oxlint/plugins-dev";
import { describe, it } from "vitest";
import plugin from "../../oxlint-plugins/data-layer";

// config.test.ts proves that oxlint runs these rules, not
// that they report. These cases prove that each rule still reports.
RuleTester.describe = describe;
RuleTester.it = it;

const tester = new RuleTester();

function rule(name: string) {
	const found = plugin.rules[name];
	if (!found) throw new Error(`plugin does not export ${name}`);
	return found;
}

tester.run("no-on-mutate", rule("no-on-mutate"), {
	valid: [
		"const ctx = await options.onMutate(snapshots);",
		"useMutation({ mutationFn, onSuccess, onError });",
		"const o = { [onMutate]: handler };",
		"const { onMutate } = options;",
		"function run({ onMutate: before }) { return before; }",
	],
	invalid: [
		{
			name: "an onMutate callback",
			code: "useMutation({ mutationFn, onMutate: async () => snapshot() });",
			errors: [{ message: /Do not write an `onMutate`/ }],
		},
		{
			name: "an onMutate method",
			code: "const options = { onMutate() { return snapshot(); } };",
			errors: [{ message: /Do not write an `onMutate`/ }],
		},
		{
			name: "a quoted onMutate key",
			code: 'const options = { "onMutate": handler };',
			errors: [{ message: /Do not write an `onMutate`/ }],
		},
	],
});

tester.run("no-inline-error-code", rule("no-inline-error-code"), {
	valid: [
		"if (isInvalidError(err)) show(err);",
		'if (event.type === "click") run();',
		'if (response.body === "ok") run();',
		"switch (event.type) { default: run(); }",
		"const { status } = err.body;",
		"const { type } = event;",
		"const { body: { status } } = err;",
		"const { body } = err;",
		"const kind = err.body[code];",
		"({ status } = err.body);",
	],
	invalid: [
		{
			name: "a strict equality",
			code: 'if (err.body.code === "invalid_title") show(err);',
			errors: [{ message: /Use a guard of @geonosis\/logic\/errors/ }],
		},
		{
			name: "a strict inequality with the member on the right",
			code: 'if ("internal" !== err.body.code) return;',
			errors: [{ message: /Use a guard of @geonosis\/logic\/errors/ }],
		},
		{
			name: "an optional chain",
			code: 'const missing = error?.body?.code === "issue_not_found";',
			errors: [{ message: /Use a guard of @geonosis\/logic\/errors/ }],
		},
		{
			name: "a switch on the error code",
			code: 'switch (err.body.code) { case "internal": retry(); }',
			errors: [{ message: /Use a guard of @geonosis\/logic\/errors/ }],
		},
		{
			name: "a read into a variable",
			code: "const kind = err.body.code;",
			errors: [{ message: /Use a guard of @geonosis\/logic\/errors/ }],
		},
		{
			name: "a read as an argument",
			code: "track(error.body.code);",
			errors: [{ message: /Use a guard of @geonosis\/logic\/errors/ }],
		},
		{
			name: "a read through a string key",
			code: 'const kind = err.body["code"];',
			errors: [{ message: /Use a guard of @geonosis\/logic\/errors/ }],
		},
		{
			name: "a destructured error code",
			code: "const { code } = err.body;",
			errors: [{ message: /Use a guard of @geonosis\/logic\/errors/ }],
		},
		{
			name: "a destructured error code with a new name",
			code: "const { code: kind, status } = error?.body;",
			errors: [{ message: /Use a guard of @geonosis\/logic\/errors/ }],
		},
		{
			name: "a nested destructure of the body",
			code: "const { body: { code } } = err;",
			errors: [{ message: /Use a guard of @geonosis\/logic\/errors/ }],
		},
		{
			name: "a nested destructure of the body with a default",
			code: "function show({ body: { code } = {} }) { return code; }",
			errors: [{ message: /Use a guard of @geonosis\/logic\/errors/ }],
		},
		{
			name: "a destructuring assignment",
			code: "let code; ({ code } = err.body);",
			errors: [{ message: /Use a guard of @geonosis\/logic\/errors/ }],
		},
		{
			name: "a destructured parameter with the body as its default",
			code: "function show({ code } = err.body) { return code; }",
			errors: [{ message: /Use a guard of @geonosis\/logic\/errors/ }],
		},
	],
});

tester.run("no-raw-fetch", rule("no-raw-fetch"), {
	valid: [
		"await client.fetch(url);",
		"const { fetch } = options; await fetch(url);",
		"function load(fetch) { return fetch(url); }",
		"const query = { fetch: load };",
		"await list.fetch();",
	],
	invalid: [
		{
			name: "a call of the global",
			code: "await fetch(url);",
			errors: [{ message: /Do not call `fetch`/ }],
		},
		{
			name: "a reference to the global",
			code: "const load = fetch;",
			errors: [{ message: /Do not call `fetch`/ }],
		},
		{
			name: "a call through window",
			code: "await window.fetch(url);",
			errors: [{ message: /Do not call `fetch`/ }],
		},
		{
			name: "a call through self",
			code: "await self.fetch(url);",
			errors: [{ message: /Do not call `fetch`/ }],
		},
		{
			name: "a destructured global",
			code: "const { fetch: load } = window;",
			errors: [{ message: /Do not call `fetch`/ }],
		},
		{
			name: "an XMLHttpRequest",
			code: "const request = new XMLHttpRequest();",
			errors: [{ message: /Do not call `fetch`/ }],
		},
		{
			name: "a call through globalThis",
			code: 'await globalThis["fetch"](url);',
			errors: [{ message: /Do not call `fetch`/ }],
		},
	],
});
