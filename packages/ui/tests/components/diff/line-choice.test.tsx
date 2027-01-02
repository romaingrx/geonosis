import {
	fireEvent,
	render,
	screen,
	waitFor,
	within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
	DiffBrowser,
	type DiffFile,
	type DiffLine,
} from "../../../src/components/diff";
import { ThemeProvider } from "../../../src/components/theme";
import { codeLine, giveElementsSize } from "../../../src/testing";
import { expectNoAxeViolations } from "../../../src/testing/axe";

const FILES: ReadonlyArray<DiffFile> = [
	{
		path: "a.ts",
		change: { kind: "modified" },
		added: 2,
		removed: 1,
		patch: "@@ -4,3 +4,4 @@\n-gone\n+came\n+more\n same\n end",
	},
	{
		path: "b.png",
		change: { kind: "added" },
		added: 0,
		removed: 0,
		patch: null,
	},
	{
		path: "c.ts",
		change: { kind: "modified" },
		added: 1,
		removed: 0,
		patch: "@@ -1 +1,2 @@\n+top\n base",
	},
];

const renderLine = vi.fn((line: DiffLine) => (
	<a href="https://example.com">{JSON.stringify(line)}</a>
));

const show = async () => {
	const shown = render(
		<ThemeProvider>
			<DiffBrowser
				files={FILES}
				layout="unified"
				isWhole
				renderLine={renderLine}
			/>
		</ThemeProvider>,
	);
	await screen.findByRole("application", { name: /^Differences/ });
	await waitFor(() => expect(codeLine("same")).toBeDefined());
	return shown;
};
const code = () => screen.getByRole("application", { name: /^Differences/ });
const answer = (name: string) => screen.findByRole("region", { name });
const spoken = () => screen.getByRole("status").textContent;

beforeEach(() => {
	giveElementsSize();
});

describe("a line of a change", () => {
	it.each([
		["came", "New line 4", { kind: "new", number: 4 }],
		["gone", "Removed line 4", { kind: "old", before: 4 }],
		["same", "Line 6", { kind: "old", before: 5, number: 6 }],
	])("opens with a click: %s", async (text, name, line) => {
		const { container } = await show();
		await userEvent.click(codeLine(text));
		expect(await answer(name)).toHaveTextContent(
			JSON.stringify({ path: "a.ts", ...line }),
		);
		await expectNoAxeViolations(container);
		await userEvent.click(codeLine(text));
		await waitFor(() =>
			expect(screen.queryByRole("region", { name })).not.toBeInTheDocument(),
		);
	});

	it("moves the answer to the next line that a person clicks", async () => {
		await show();
		await userEvent.click(codeLine("came"));
		await answer("New line 4");
		// A browser scrolls to and focuses only what has a place in the code.
		const places: Array<Element | null | undefined> = [];
		const scroll = vi
			.spyOn(Element.prototype, "scrollIntoView")
			.mockImplementation(function (this: Element) {
				places.push(this.closest("[slot]")?.assignedSlot);
			});
		// A click moves the focus here in a browser, but not in jsdom.
		code().focus();
		fireEvent.click(codeLine("more"));
		await waitFor(() => expect(places).toEqual([expect.any(Element)]));
		scroll.mockRestore();
		expect(await answer("New line 5")).toHaveFocus();
		expect(
			screen.queryByRole("region", { name: "New line 4" }),
		).not.toBeInTheDocument();
	});

	it("is not chosen by the click that selects text", async () => {
		await show();
		const selection = vi.spyOn(window, "getSelection");
		// jsdom selects no text in a shadow root.
		selection.mockReturnValue({ type: "Range" } as Selection);
		await userEvent.click(codeLine("came"));
		selection.mockRestore();
		expect(spoken()).toBe("");
	});

	it("is reached, read and opened with the keyboard", async () => {
		await show();
		code().focus();
		for (const heard of [
			"Removed line 4, a.ts: gone",
			"New line 4, a.ts: came",
			"New line 5, a.ts: more",
			"Line 6, a.ts: same",
			"Line 7, a.ts: end",
			"New line 1, c.ts: top",
			"Line 2, c.ts: base",
		]) {
			// oxlint-disable-next-line no-await-in-loop -- each key follows the one before
			await userEvent.keyboard("{ArrowDown}");
			expect(spoken()).toBe(heard);
		}
		await userEvent.keyboard("{ArrowDown}");
		expect(spoken()).toBe("Line 2, c.ts: base");
		await userEvent.keyboard("{ArrowUp}{ArrowUp}");
		expect(spoken()).toBe("Line 7, a.ts: end");

		await userEvent.keyboard("{Enter}");
		const shown = await answer("Line 7");
		await waitFor(() => expect(shown).toHaveFocus());
		await userEvent.tab();
		expect(within(shown).getByRole("link")).toHaveFocus();
	});

	it("closes with Escape before the page sees the key", async () => {
		await show();
		code().focus();
		await userEvent.keyboard("{ArrowDown}{Enter}");
		const shown = await answer("Removed line 4");
		await waitFor(() => expect(shown).toHaveFocus());
		const seen: boolean[] = [];
		const see = (event: KeyboardEvent) => seen.push(event.defaultPrevented);
		document.addEventListener("keydown", see);
		await userEvent.keyboard("{Escape}");
		await waitFor(() => expect(shown).not.toBeInTheDocument());
		expect(code()).toHaveFocus();
		await userEvent.keyboard("{Escape}");
		document.removeEventListener("keydown", see);
		expect(seen).toEqual([true, false]);
	});
});
