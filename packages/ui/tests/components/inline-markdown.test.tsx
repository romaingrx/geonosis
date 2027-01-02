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
		[
			"```sh\nshop \\\n  __check__\n```",
			'<code class="markdown-code">```sh\nshop \\\n  __check__\n```</code>',
		],
		["# 1. Title", "# 1. Title"],
		["- item", "- item"],
		["the [format](https://a.test/v2)", "the [format](https://a.test/v2)"],
		["see https://a.test/v2", "see https://a.test/v2"],
		["![alt](https://a.test/x.png)", "![alt](https://a.test/x.png)"],
		["<img src=x onerror=y>", "&lt;img src=x onerror=y&gt;"],
		["Ann &amp; Bob", "Ann &amp; Bob"],
		[
			"Which?&#917601;&#xE006C; **&#8203;**",
			"Which?&amp;#917601;&amp;#xE006C; <strong>&amp;#8203;</strong>",
		],
		["&#65;&#x1F600;&#128;", "A😀€"],
		["a&#9;b", "a\tb"],
		[
			"<http://a.test/&#917601;?a&amp;b&#65;>",
			"http://a.test/&amp;#917601;?a&amp;bA",
		],
		["https://a.test/?a&amp;b&#65;/x", "https://a.test/?a&amp;bA/x"],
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
