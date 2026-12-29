import { CodeBlock } from "@geonosis/ui/components/code";
import { renderSuspending } from "@geonosis/ui/testing";
import { act, waitFor } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import { describe, expect, it, onTestFinished, vi } from "vitest";
import { requestLanguage } from "../../src/lib/highlight";

/** The words of a code by their color, without the ones in the main color. */
function colored(container: HTMLElement): [string, string][] {
	return [...container.querySelectorAll<HTMLElement>("pre span")]
		.map(({ style, textContent }): [string, string] => [
			textContent,
			style.color,
		])
		.filter(([, color]) => color !== "var(--code-foreground)");
}

/** The code as the first page load has it: no language is there yet. */
const firstLoad = it.extend("code", async () => {
	vi.resetModules();
	return {
		...(await import("../../src/components/code")),
		...(await import("../../src/lib/highlight")),
	};
});

const goOnline = () => vi.doUnmock("../../src/lib/shiki");

/** The same, but the code of the highlighter does not arrive. */
const offline = firstLoad.extend("code", ({ code }, { onCleanup }) => {
	vi.doMock("../../src/lib/shiki", () => {
		throw new Error("offline");
	});
	onCleanup(goOnline);
	return code;
});

describe("CodeBlock", () => {
	const code = 'const a = "b";\n\nlet c = 1;\n';

	firstLoad("shows the text at once", ({ code: { CodeBlock: Block } }) => {
		expect(renderToString(<Block code="const a" language="ts" />)).toContain(
			"const a",
		);
	});

	it("shows the same text in colors", async () => {
		await renderSuspending(<CodeBlock code={code} language="ts" />);

		await waitFor(() =>
			expect(colored(document.body)).toContainEqual([
				"const",
				"var(--code-token-keyword)",
			]),
		);
		expect(document.querySelector("pre")?.textContent).toBe(code);
	});

	it.each([
		"TypeScript",
		" ts ",
		"ts title=a.ts",
		"ts{1,3}",
		"typescriptreact",
	])("knows the language %j", async (language) => {
		expect(await requestLanguage("", language)?.promise).not.toBeNull();
	});

	it.each(["klingon", "constructor", "text"])(
		"does not know the language %j",
		async (language) => {
			expect(await requestLanguage("", language)?.promise).toBeNull();
		},
	);

	it.each([undefined, null, " "])("loads nothing for %j", (language) => {
		expect(requestLanguage("const a", language)).toBeNull();
	});

	it("keeps a very long code plain", () => {
		expect(requestLanguage("a".repeat(20_001), "ts")).toBeNull();
	});
});

describe("a highlighter that does not load", () => {
	offline("leaves the code as plain text", async ({ code }) => {
		await renderSuspending(
			<>
				<p>before</p>
				<code.CodeBlock code="const a" language="ts" />
			</>,
		);

		const load = code.requestLanguage("const a", "ts");
		expect(await act(async () => await load?.promise)).toBeNull();
		expect(document.body).toHaveTextContent("beforeconst a");
		expect(colored(document.body)).toEqual([]);
	});

	offline("gets a new try later", async ({ code }) => {
		vi.useFakeTimers();
		onTestFinished(() => void vi.useRealTimers());
		const first = code.requestLanguage("", "ts");
		expect(await first?.promise).toBeNull();
		expect(code.requestLanguage("", "ts")).toBe(first);

		vi.advanceTimersByTime(10_000);
		goOnline();

		expect(await code.requestLanguage("", "ts")?.promise).not.toBeNull();
	});
});
