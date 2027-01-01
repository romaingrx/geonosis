import {
	InlineMarkdown,
	inlineMarkdownText,
} from "@geonosis/ui/components/markdown";
import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";

describe("InlineMarkdown", () => {
	it.each([
		[
			"Run `a && b`, **now**, *soon*, ~~never~~",
			'Run <code class="markdown-code">a &amp;&amp; b</code>, <strong>now</strong>, <em>soon</em>, <s>never</s>',
		],
		["**a `b`**", '<strong>a <code class="markdown-code">b</code></strong>'],
		["one\ntwo", "one<br>two"],
		["# 1. Title", "# 1. Title"],
		["- item", "- item"],
		["a [link](javascript:x) b", "a link b"],
		["![alt](https://a.test/x.png)", "!alt"],
		["<img src=x onerror=y>", "&lt;img src=x onerror=y&gt;"],
		["Ann &amp; Bob", "Ann &amp; Bob"],
		["[](https://a.test)", "[](https://a.test)"],
	])("shows %j", (source, html) => {
		const { container } = render(<InlineMarkdown source={source} />);
		expect(container.innerHTML).toBe(html);
	});
});

describe("inlineMarkdownText", () => {
	it.each([
		["Add `poggle check` **now**", "Add poggle check now"],
		["one\ntwo", "one two"],
		["[](https://a.test)", "[](https://a.test)"],
	])("names %j without its marks", (source, text) => {
		expect(inlineMarkdownText(source)).toBe(text);
	});
});
