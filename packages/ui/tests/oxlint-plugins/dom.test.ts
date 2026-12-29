import { RuleTester } from "oxlint/plugins-dev";
import { describe, it } from "vitest";
import plugin from "../../oxlint-plugins/dom";

RuleTester.describe = describe;
RuleTester.it = it;

const tester = new RuleTester({
	languageOptions: { parserOptions: { lang: "tsx" } },
});

const rule = plugin.rules["no-element-search"];
if (!rule) throw new Error("plugin does not export no-element-search");

const search = { message: /Do not search the page for an element/ };

tester.run("no-element-search", rule, {
	valid: [
		{ name: "a ref", code: "inputRef.current?.focus();" },
		{ name: "the focused element", code: "document.activeElement;" },
		{ name: "the pressed control", code: 'event.target.closest("button");' },
		{ name: "a function of the same name", code: "querySelector(root);" },
	],
	invalid: [
		{
			name: "a search of the document",
			code: 'document.querySelector("[data-slot=panel] :focus");',
			errors: [search],
		},
		{
			name: "a search with a type",
			code: 'document.querySelector<HTMLElement>("input");',
			errors: [search],
		},
		{
			name: "a search of the parent",
			code: 'event.currentTarget.parentElement?.querySelector("input")?.focus();',
			errors: [search],
		},
		{
			name: "a search for all matches",
			code: 'root.querySelectorAll("li");',
			errors: [search],
		},
		{
			name: "a search by id",
			code: 'document.getElementById("main");',
			errors: [search],
		},
		{
			name: "a walk through the page",
			code: "document.createTreeWalker(document.body);",
			errors: [search],
		},
		{
			name: "a computed name",
			code: 'document["getElementsByClassName"]("row");',
			errors: [search],
		},
		{
			name: "a search in a variable",
			code: "const find = root.querySelector;",
			errors: [search],
		},
		{
			name: "a destructured search",
			code: "const { querySelector: find } = document;",
			errors: [search],
		},
	],
});
