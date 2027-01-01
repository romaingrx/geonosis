import { render, screen, waitFor, within } from "@testing-library/react";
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

const FILES: ReadonlyArray<DiffFile> = [
	{
		path: "src/date.ts",
		change: { kind: "modified" },
		added: 1,
		removed: 1,
		patch: "@@ -1 +1 @@\n-const day = 1;\n+const day = 2;",
	},
	{
		path: "src/<odd> name.ts",
		change: { kind: "renamed", from: "src/old.ts" },
		added: 1,
		removed: 0,
		patch: "@@ -1 +1,2 @@\n const a = 1;\n+const b = 2;",
	},
	{
		path: "logo.png",
		change: { kind: "added" },
		added: 0,
		removed: 0,
		patch: null,
	},
];

const show = (layout: DiffLayout = "unified") =>
	render(
		<ThemeProvider>
			<DiffBrowser
				files={FILES}
				layout={layout}
				renderMissing={({ path }) => `Nothing to show for ${path}`}
			>
				The parts
			</DiffBrowser>
		</ThemeProvider>,
	);

/** What the library drew, which it keeps in a shadow root for each file. */
const drawn = (container: HTMLElement) =>
	[...container.querySelectorAll("*")].flatMap(({ shadowRoot }) =>
		shadowRoot === null ? [] : [shadowRoot],
	);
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
		).toEqual(["date.ts+1−1", "<odd> name.ts+1", "logo.png"]);
		expect(within(list).getByText("src")).toBeVisible();
		expect(screen.getByText("3 files")).toBeVisible();
		await expectNoAxeViolations(container);
	});

	it("draws the lines, and says what has none", async () => {
		const { container } = show();
		await screen.findByText("Nothing to show for logo.png");
		const text = drawn(container).map((root) => root.textContent);
		expect(text[0]).toContain("const day = 2;");
		expect(text[1]).toContain("<odd> name.ts");
		expect(text[1]).toContain("old.ts");
		expect(screen.queryByText(/for src/)).not.toBeInTheDocument();
	});

	it("goes to the file that a person opens", async () => {
		const scrollTo = vi.fn();
		Element.prototype.scrollTo = scrollTo;
		show();
		await screen.findByText("Nothing to show for logo.png");
		const button = screen.getByRole("button", { name: /^logo\.png/ });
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
});
