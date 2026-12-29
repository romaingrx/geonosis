import { Dialog, DialogContent, DialogTitle } from "@geonosis/ui/dialog";
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Editor } from "@tiptap/core";
import { EditorView } from "@tiptap/pm/view";
import { StrictMode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MarkdownEditor } from "../../src/components/markdown/markdown-editor";
import { MarkdownView } from "../../src/components/markdown/markdown-view";
import { createMarkdownExtensions } from "../../src/components/markdown/schema";
import { expectNoAxeViolations } from "../../src/testing/axe";

async function openEditor(value: string | null = null) {
	const onChange = vi.fn<(value: string | null) => void>();
	const user = userEvent.setup();
	render(
		<MarkdownEditor
			value={value}
			onChange={onChange}
			attributes={{ "aria-label": "Text" }}
		/>,
	);
	const editor = await screen.findByRole("textbox", { name: "Text" });
	await user.click(editor);
	return { user, editor, onChange };
}

const selected = () => screen.getByRole("option", { selected: true });

describe("the slash menu", () => {
	it("inserts the highlighted block in place of the search", async () => {
		const { user, editor, onChange } = await openEditor();

		await user.keyboard("/quote");
		const menu = await screen.findByRole("listbox", { name: "Insert a block" });
		expect(within(menu).getAllByRole("option")).toHaveLength(1);
		await user.keyboard("{Enter}Said");

		expect(editor.querySelector("blockquote")).toHaveTextContent("Said");
		expect(onChange).toHaveBeenLastCalledWith("> Said");
		expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
	});

	it("moves with the arrows and tells a screen reader where it is", async () => {
		const { user, editor } = await openEditor();
		await user.keyboard("/");
		await screen.findByRole("listbox");

		expect(selected()).toHaveTextContent("Heading 1");
		await user.keyboard("{ArrowDown}");
		expect(selected()).toHaveTextContent("Heading 2");
		expect(editor).toHaveAttribute("aria-activedescendant", selected().id);
		await user.keyboard("{ArrowUp}{ArrowUp}");
		expect(selected()).toHaveTextContent("Divider");

		await user.keyboard("{Escape}");
		expect(editor).not.toHaveAttribute("aria-activedescendant");
	});

	it("highlights the best match, until the person chooses", async () => {
		const { user } = await openEditor();
		await user.keyboard("/t");
		await screen.findByRole("listbox");
		expect(selected()).toHaveTextContent("Table");

		await user.keyboard("{Backspace}");
		expect(selected()).toHaveTextContent("Heading 1");
		await user.keyboard("{ArrowUp}h{Backspace}");
		expect(selected()).toHaveTextContent("Divider");
	});

	it("inserts the block that a person clicks", async () => {
		const { user, editor } = await openEditor();
		await user.keyboard("/");

		await user.click(await screen.findByRole("option", { name: /^Table/ }));

		expect(editor.querySelectorAll("th")).toHaveLength(3);
	});

	it.each([
		["a word", "and/or"],
		["code", "```{Enter}/"],
		["a search that finds nothing", "/zzzz"],
	])("stays closed for a slash in %s", async (_, typed) => {
		const { user, editor } = await openEditor();

		await user.keyboard(typed);

		expect(editor).toHaveTextContent("/");
		expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
	});

	it("leaves out the blocks that a table cell cannot hold", async () => {
		const { user, editor } = await openEditor();
		await user.keyboard("/table{Enter}");
		await waitFor(() => expect(editor.querySelector("th")).not.toBeNull());

		await user.keyboard("/");

		expect(editor).toHaveTextContent("/");
		expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
	});

	it("has no accessibility violation", async () => {
		const { user } = await openEditor();
		await user.keyboard("/");
		await screen.findByRole("listbox");

		await expectNoAxeViolations(screen.getByRole("listbox"));
	});
});

async function openForm() {
	const opened = await openEditor("word");
	await opened.user.tripleClick(opened.editor);
	await opened.user.keyboard("{Control>}a{/Control}");
	await opened.user.click(await screen.findByRole("button", { name: "Link" }));
	return {
		...opened,
		input: await screen.findByRole("textbox", { name: "Link address" }),
	};
}

describe("the link form", () => {
	it.each([
		["example.com", "https://example.com"],
		["localhost:3000/a", "https://localhost:3000/a"],
		["http://example.com", "http://example.com"],
		["team@example.com", "mailto:team@example.com"],
	])("links the selected text to %s", async (address, href) => {
		const { user, input, onChange } = await openForm();

		await user.type(input, `${address}{Enter}`);

		expect(onChange).toHaveBeenLastCalledWith(`[word](${href})`);
	});

	it.each(["not a link", "ftp://example.com"])(
		"refuses %j and keeps it in the input",
		async (address) => {
			const { user, input, onChange } = await openForm();

			await user.type(input, `${address}{Enter}`);

			expect(screen.getByRole("alert")).toHaveTextContent("Not a web address");
			expect(input).toHaveValue(address);
			expect(input).toHaveFocus();
			expect(onChange).not.toHaveBeenCalled();
		},
	);
});

describe("the format menu", () => {
	it.each([
		["# word", "Bulleted list", "- word"],
		["- word", "Heading 1", "# word"],
		["```\nword\n```", "Numbered list", "1. word"],
	])("turns %j into a %s", async (value, name, changed) => {
		const { user, onChange } = await openEditor(value);
		await user.keyboard("{Control>}a{/Control}");

		await user.click(await screen.findByRole("button", { name }));

		expect(onChange).toHaveBeenLastCalledWith(changed);
	});
});

describe("a table", () => {
	afterEach(() => {
		vi.restoreAllMocks();
	});

	it.each([
		["{ArrowUp}", ["P", "DIV"]],
		["{ArrowDown}", ["DIV"]],
		["{Tab>8/}{ArrowUp}", ["DIV"]],
		["{Tab>8/}{ArrowDown}", ["DIV", "P"]],
	])("starts a line past its edge only, with %s", async (keys, blocks) => {
		// jsdom has no layout, which tells if the caret is at the edge of its cell.
		vi.spyOn(EditorView.prototype, "endOfTextblock").mockReturnValue(true);
		const { user, editor } = await openEditor();
		await user.keyboard("/table{Enter}");

		await user.keyboard(keys);

		expect([...editor.children].map(({ tagName }) => tagName)).toEqual(blocks);
	});

	it("gets a row from its menu", async () => {
		const { user, editor } = await openEditor();
		await user.keyboard("/table{Enter}");

		await user.click(
			await screen.findByRole("button", { name: "Add a row below" }),
		);

		expect(editor.querySelectorAll("tr")).toHaveLength(4);
	});
});

async function openDialog(value: string | null) {
	const user = userEvent.setup();
	const onOpenChange = vi.fn();
	render(
		<Dialog open onOpenChange={onOpenChange}>
			<DialogContent>
				<DialogTitle>New issue</DialogTitle>
				<MarkdownEditor value={value} attributes={{ "aria-label": "Text" }} />
			</DialogContent>
		</Dialog>,
	);
	const editor = await screen.findByRole("textbox", { name: "Text" });
	await user.click(editor);
	return { user, editor, onOpenChange };
}

describe("Escape in an editor in a dialog", () => {
	it.each([
		["listbox", "Insert a block", null, "/"],
		["toolbar", "Format", "word", "{Control>}a{/Control}"],
		["toolbar", "Table", null, "/table{Enter}"],
		["toolbar", "Link", "[word](https://a.test)", "{ArrowRight}"],
	])("closes only the %s %j", async (role, name, value, keys) => {
		const { user, onOpenChange } = await openDialog(value);
		await user.keyboard(keys);
		await screen.findByRole(role, { name });

		await user.keyboard("{Escape}");

		expect(screen.queryByRole(role, { name })).not.toBeInTheDocument();
		expect(onOpenChange).not.toHaveBeenCalled();
	});

	it("closes only the menu that Tab entered", async () => {
		const { user, editor, onOpenChange } = await openDialog("word");
		await user.keyboard("{Control>}a{/Control}");
		const menu = await screen.findByRole("toolbar", { name: "Format" });

		await user.tab();
		expect(menu).toHaveFocus();
		await user.keyboard("{Escape}");

		await waitFor(() => expect(editor).toHaveFocus());
		expect(menu).not.toBeInTheDocument();
		expect(onOpenChange).not.toHaveBeenCalled();
	});

	it("lets the menu come back with the same selection", async () => {
		const { user } = await openDialog("word");
		await user.keyboard("{Control>}a{/Control}");
		await screen.findByRole("toolbar", { name: "Format" });

		await user.keyboard("{Escape}{ArrowRight}{Control>}a{/Control}");

		expect(
			await screen.findByRole("toolbar", { name: "Format" }),
		).toBeVisible();
	});

	it("brings the focus back from a menu that Alt+F10 entered", async () => {
		const { user, editor, onOpenChange } = await openDialog(null);
		await user.keyboard("/table{Enter}");
		const menu = await screen.findByRole("toolbar", { name: "Table" });

		await user.keyboard("{Alt>}{F10}{/Alt}");
		expect(menu).toHaveFocus();
		await user.tab();
		expect(
			screen.getByRole("button", { name: "Add a row below" }),
		).toHaveFocus();
		await user.keyboard("{Escape}");

		await waitFor(() => expect(editor).toHaveFocus());
		expect(menu).not.toBeInTheDocument();
		expect(onOpenChange).not.toHaveBeenCalled();
	});
});

describe("the link at the caret", () => {
	it("opens in a new tab, and goes away without its text", async () => {
		const { user, onChange } = await openEditor("[word](https://a.test)");
		await user.keyboard("{ArrowRight}");
		const menu = await screen.findByRole("toolbar", { name: "Link" });

		expect(within(menu).getByRole("link")).toHaveAttribute(
			"href",
			"https://a.test",
		);
		await user.click(
			within(menu).getByRole("button", { name: "Remove the link" }),
		);

		expect(onChange).toHaveBeenLastCalledWith("word");
	});
});

it("leaves nothing behind when it closes with a menu open", async () => {
	const user = userEvent.setup();
	const { unmount } = render(
		<StrictMode>
			<MarkdownEditor value="word" attributes={{ "aria-label": "Text" }} />
		</StrictMode>,
	);
	await user.click(await screen.findByRole("textbox", { name: "Text" }));
	await user.keyboard("{Control>}a{/Control}");
	await screen.findByRole("toolbar", { name: "Format" });

	unmount();

	expect(document.body).toHaveTextContent(/^$/);
	expect(screen.queryByRole("toolbar")).not.toBeInTheDocument();
});

function colors(root: HTMLElement) {
	return [...root.querySelectorAll<HTMLElement>("pre span")].map(
		({ style, textContent }) => [textContent, style.color],
	);
}

/** React resumes a render that suspends only in an `act` that waits for it. */
function openView(source: string) {
	return act(async () => {
		const { container } = render(<MarkdownView source={source} />);
		await import("../../src/components/markdown/markdown-content");
		return container;
	});
}

describe("the colors of a code", () => {
	const source = '```ts\nconst a = "b"; // c\n```';

	it("are the same in the view, and stay out of the text", async () => {
		const { user, editor, onChange } = await openEditor(source);
		const view = await openView(source);

		await waitFor(() => expect(colors(editor)).not.toEqual([]));
		await waitFor(() => expect(colors(view)).toEqual(colors(editor)));
		await user.keyboard("!");

		const saved = onChange.mock.lastCall?.[0];
		expect(saved).toContain("!");
		expect(saved?.replace("!", "")).toBe(source);
	});

	it("lets no other word of a fence become a class", async () => {
		const fence = "```ts fixed inset-0\na\n```";
		const { editor } = await openEditor(fence);
		const view = await openView(fence);

		for (const root of [editor, view])
			expect(root.querySelector("code")?.className).toBe("language-ts");
	});

	it("does not lose the language in a copy from the view", async () => {
		const view = await openView(source);
		await waitFor(() => expect(colors(view)).not.toEqual([]));
		const editor = new Editor({ extensions: createMarkdownExtensions() });

		editor.commands.setContent(view.innerHTML);

		expect(editor.getMarkdown()).toBe(source);
		editor.destroy();
	});
});
