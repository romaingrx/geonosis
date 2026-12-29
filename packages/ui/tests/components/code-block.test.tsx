import { CodeBlock } from "@geonosis/ui/components/code";
import { act, render, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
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

/** React resumes a render that suspends only in an `act` that waits for it. */
function renderLoaded(
	ui: ReactNode,
	load: () => ReturnType<typeof requestLanguage>,
) {
	return act(async () => {
		render(ui);
		await load()?.promise;
	});
}

describe("CodeBlock", () => {
	const code = 'const a = "b";\n\nlet c = 1;\n';

	it("shows the text at once", async () => {
		// Another test may have loaded the language already.
		vi.resetModules();
		const { CodeBlock: Fresh } = await import("@geonosis/ui/components/code");

		expect(renderToString(<Fresh code="const a" language="ts" />)).toContain(
			"const a",
		);
	});

	it("shows the same text in colors", async () => {
		await renderLoaded(<CodeBlock code={code} language="ts" />, () =>
			requestLanguage(code, "ts"),
		);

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
	beforeEach(() => {
		vi.resetModules();
		vi.doMock("../../src/lib/shiki", () => {
			throw new Error("offline");
		});
	});
	afterEach(() => {
		vi.doUnmock("../../src/lib/shiki");
		vi.useRealTimers();
	});

	it("leaves the code as plain text", async () => {
		const { CodeBlock: Fresh } = await import("../../src/components/code");
		const { requestLanguage: load } = await import("../../src/lib/highlight");
		await renderLoaded(
			<>
				<p>before</p>
				<Fresh code="const a" language="ts" />
			</>,
			() => load("const a", "ts"),
		);

		expect(document.body).toHaveTextContent("beforeconst a");
		expect(colored(document.body)).toEqual([]);
	});

	it("gets a new try later", async () => {
		vi.useFakeTimers();
		const { requestLanguage: load } = await import("../../src/lib/highlight");
		const first = load("", "ts");
		expect(await first?.promise).toBeNull();
		expect(load("", "ts")).toBe(first);

		vi.advanceTimersByTime(10_000);
		vi.doUnmock("../../src/lib/shiki");

		expect(await load("", "ts")?.promise).not.toBeNull();
	});
});
