import { CodeBlock } from "@geonosis/ui/components/code";
import { render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { languageLoad } from "../../src/lib/highlight";

/** The words of a code by their color, without the ones in the main color. */
function colored(container: HTMLElement): [string, string][] {
	return [...container.querySelectorAll<HTMLElement>("pre span")]
		.map(({ style, textContent }): [string, string] => [
			textContent,
			style.color,
		])
		.filter(([, color]) => color !== "var(--code-foreground)");
}

afterEach(() => vi.doUnmock("shiki/langs"));

describe("CodeBlock", () => {
	it("shows the text first, then its colors", async () => {
		const code = 'const a = "b";\n\nlet c = 1;\n';
		const { container } = render(<CodeBlock code={code} language="ts" />);

		expect(container.querySelector("pre")?.textContent).toBe(code);
		expect(colored(container)).toEqual([]);
		await waitFor(() =>
			expect(colored(container)).toContainEqual([
				"const",
				"var(--code-token-keyword)",
			]),
		);
		expect(container.querySelector("pre")?.textContent).toBe(code);
	});

	it.each(["TypeScript", " ts ", "ts title=a.ts", "ts{1,3}"])(
		"knows the language %j",
		(language) => {
			expect(languageLoad("", language)).not.toBeNull();
		},
	);

	it.each([undefined, null, "", "klingon", "constructor", "text"])(
		"keeps a code in %j plain",
		(language) => {
			expect(languageLoad("", language)).toBeNull();
			render(<CodeBlock code="const a" language={language} />);
			expect(screen.getByText("const a")).toBeInTheDocument();
		},
	);

	it("keeps a very long code plain", () => {
		expect(languageLoad("a".repeat(60_000), "ts")).toBeNull();
	});

	it("keeps a code plain when its grammar does not load", async () => {
		vi.resetModules();
		vi.doMock("shiki/langs", () => ({
			bundledLanguages: { ts: () => Promise.reject(new Error("offline")) },
		}));
		const fresh = await import("../../src/lib/highlight");

		await expect(fresh.languageLoad("", "ts")?.promise).resolves.toBeNull();
	});
});
