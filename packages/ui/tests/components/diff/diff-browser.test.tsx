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
	type DiffLayout,
} from "../../../src/components/diff";
import { ThemeProvider } from "../../../src/components/theme";
import { giveElementsSize } from "../../../src/testing";
import { expectNoAxeViolations } from "../../../src/testing/axe";
import { setupViewport } from "../../../src/testing/viewport";

const viewport = setupViewport();

const TEXT: DiffFile = {
	path: "src/date.ts",
	change: { kind: "modified" },
	added: 1,
	removed: 1,
	patch: "@@ -1 +1 @@\n-const day = 1;\n+const day = 2;",
};

const PICTURE: DiffFile = {
	path: "logo.png",
	change: { kind: "added" },
	added: 0,
	removed: 0,
	patch: null,
};

const FILES: ReadonlyArray<DiffFile> = [
	TEXT,
	{
		path: "src/<odd> name.ts",
		change: { kind: "renamed", from: "src/old.ts" },
		added: 1,
		removed: 0,
		patch: "@@ -1 +1,2 @@\n const a = 1;\n+const b = 2;",
	},
	PICTURE,
];

/** Each line is as high as any element here. */
const LINE_HEIGHT = 800;

const nextFrame = () =>
	new Promise((resolve) => {
		requestAnimationFrame(resolve);
	});

const browser = (
	files = FILES,
	layout: DiffLayout = "unified",
	isWhole = true,
) => (
	<ThemeProvider>
		<DiffBrowser
			files={files}
			layout={layout}
			isWhole={isWhole}
			source={<a href="https://example.com">All of it</a>}
		>
			The parts
		</DiffBrowser>
	</ThemeProvider>
);
const show = (layout?: DiffLayout, files?: typeof FILES, isWhole?: boolean) =>
	render(browser(files, layout, isWhole));

/** What the library drew, which it keeps in a shadow root for each file. */
const drawn = (container: HTMLElement) =>
	[...container.querySelectorAll("*")].flatMap(({ shadowRoot }) =>
		shadowRoot === null ? [] : [shadowRoot],
	);
/** The line over each file, which is ours. */
const headersOf = (container: HTMLElement) =>
	drawn(container).map(({ host }) => host.textContent);
const layoutsOf = (container: HTMLElement) =>
	drawn(container).flatMap((root) =>
		[...root.querySelectorAll<HTMLElement>("[data-diff-type]")].map(
			(diff) => diff.dataset["diffType"],
		),
	);

beforeEach(() => giveElementsSize());

describe("DiffBrowser", () => {
	it("lists each file under its folder, with its lines", async () => {
		const { container } = show();
		const list = screen.getByRole("list", { name: "Changed files" });
		expect(
			within(list)
				.getAllByRole("button")
				.map((button) => button.textContent),
		).toEqual(["date.ts+1−1", "Renamed<odd> name.ts+1", "Newlogo.png"]);
		expect(within(list).getByText("src/")).toBeVisible();
		expect(screen.getByText("3 files")).toBeVisible();
		await expectNoAxeViolations(container);
	});

	it("draws the lines, and says what has none", async () => {
		const { container } = show();
		await screen.findByText(/^No lines to show/);
		expect(drawn(container)[0]?.textContent).toContain("const day = 2;");
		await waitFor(() =>
			expect(headersOf(container)).toEqual([
				"src/date.ts+1−1",
				"Renamedsrc/<odd> name.tswas src/old.ts+1",
				"Newlogo.pngNo lines to show All of it",
			]),
		);
	});

	it("says that a file or a change is too large", async () => {
		const { container } = show(
			"unified",
			[{ ...TEXT, added: 9000, patch: null }],
			false,
		);
		await screen.findByText(/^Too large to show/);
		await waitFor(() =>
			expect(headersOf(container)).toEqual([
				"src/date.tsToo large to show All of it",
			]),
		);
		expect(screen.getByRole("status")).toHaveTextContent(
			"Some files are missing. All of it",
		);
	});

	it("goes to the file that a person opens", async () => {
		const scrollTo = vi.fn();
		Element.prototype.scrollTo = scrollTo;
		show();
		await screen.findByText(/^No lines to show/);
		const button = screen.getByRole("button", { name: /^New ?logo\.png/ });
		await userEvent.click(button);
		expect(button).toHaveAttribute("aria-current", "true");
		await waitFor(() => expect(scrollTo).toHaveBeenCalled());
	});

	it("takes two columns on a wide screen only", async () => {
		const wide = show("split");
		await waitFor(() => expect(layoutsOf(wide.container)).toContain("split"));
		wide.unmount();
		viewport.setMobile();
		const phone = show("split");
		await waitFor(() => expect(layoutsOf(phone.container)).not.toEqual([]));
		expect(layoutsOf(phone.container)).not.toContain("split");
	});

	it("folds the list on a phone", async () => {
		viewport.setMobile();
		show();
		expect(screen.queryByRole("list")).not.toBeInTheDocument();
		await userEvent.click(screen.getByRole("button", { name: /3 files/ }));
		await userEvent.click(screen.getByRole("button", { name: /^date\.ts/ }));
		await waitFor(() =>
			expect(screen.queryByRole("list")).not.toBeInTheDocument(),
		);
	});

	it("shows the files in the order of the list", async () => {
		const { container } = show("unified", [
			{ ...TEXT, path: "a/b.ts" },
			{ ...TEXT, path: "a/c/d.ts" },
			{ ...TEXT, path: "a/e.ts" },
		]);
		await waitFor(() => expect(drawn(container)).toHaveLength(3));
		await waitFor(() =>
			expect(headersOf(container)).toEqual([
				"a/b.ts+1−1",
				"a/e.ts+1−1",
				"a/c/d.ts+1−1",
			]),
		);
		expect(
			screen.getAllByRole("button").map((button) => button.textContent),
		).toEqual(["b.ts+1−1", "e.ts+1−1", "d.ts+1−1"]);
	});

	it("shows the characters that hide what the code does", async () => {
		const { container } = show("unified", [
			{
				...TEXT,
				path: "a\u202E.ts",
				patch: "@@ -1 +1 @@\n-a\n+b \u202E// safe\u2066\u200B 👩\u200D💻",
			},
		]);
		await waitFor(() =>
			expect(drawn(container)[0]?.textContent).toContain(
				"b ⟨U+202E⟩// safe⟨U+2066⟩⟨U+200B⟩ 👩\u200D💻",
			),
		);
		expect(
			screen.getByRole("button", { name: /^a⟨U\+202E⟩\.ts/ }),
		).toBeVisible();
	});

	it.each([
		["a \u200F<\u200F\u200E b", "a ⟨U+200F⟩<⟨U+200F⟩⟨U+200E⟩ b"],
		["// safe\u2028evil()", "// safe⟨U+2028⟩evil()"],
		["// safe\revil()", "// safe⟨U+000D⟩evil()"],
		['"\u{E0101}\u{E0150}"', '"⟨U+E0101⟩⟨U+E0150⟩"'],
		["is\u200DAdmin", "is⟨U+200D⟩Admin"],
		["❤\uFE0F\u200D🔥 1\uFE0F\u20E3", "❤\uFE0F\u200D🔥 1\uFE0F\u20E3"],
		["❤\uFE0F\uFE0E", "❤\uFE0F⟨U+FE0E⟩"],
	])("draws %j as %j", async (line, shown) => {
		const { container } = show("unified", [
			{ ...TEXT, patch: `@@ -1 +1 @@\n-old\n+${line}\n` },
		]);
		await waitFor(() =>
			expect(drawn(container)[0]?.textContent).toContain(shown),
		);
	});

	it.each(["", "\n"])(
		"draws no mark for the end of a line: %j",
		async (end) => {
			const { container } = show("unified", [
				{ ...TEXT, patch: `@@ -1 +1 @@\n-old\r\n+new\r${end}` },
			]);
			await waitFor(() =>
				expect(drawn(container)[0]?.textContent).toContain("new"),
			);
			expect(drawn(container)[0]?.textContent).not.toContain("U+000D");
		},
	);

	it("scrolls with the keyboard", async () => {
		show();
		const code = await screen.findByRole("region", { name: "Differences" });
		screen.getByRole("button", { name: /^New ?logo\.png/ }).focus();
		await userEvent.tab();
		expect(code).toHaveFocus();
	});
});

const lines = (from: number, count: number): DiffFile => ({
	path: "src/date.ts",
	change: { kind: "added" },
	added: count,
	removed: 0,
	patch: [
		`@@ -0,0 +1,${count} @@`,
		...Array.from({ length: count }, (_, at) => `+line ${from + at}`),
	].join("\n"),
});

describe("the lines in view", () => {
	it.each([
		["at the start", 0, []],
		["further down", 400, []],
		["below a file without lines", 0, [PICTURE]],
	])("stay when lines come in above, %s", async (_, top, before) => {
		giveElementsSize();
		const { container, rerender } = render(browser([...before, lines(0, 200)]));
		await waitFor(() =>
			expect(drawn(container)[before.length]?.textContent).toContain("line 1"),
		);
		const scroller = screen.getByRole("region", { name: "Differences" });
		// jsdom does not scroll.
		scroller.scrollTo = (to?: ScrollToOptions | number) => {
			if (typeof to === "object") scroller.scrollTop = to.top ?? 0;
		};
		scroller.scrollTop = top;
		fireEvent.scroll(scroller);
		await nextFrame();
		rerender(browser([...before, lines(-10, 210)]));
		await waitFor(() =>
			expect(scroller.scrollTop).toBe(top + 10 * LINE_HEIGHT),
		);
	});
});
