import { Dialog, DialogContent, DialogTitle } from "@geonosis/ui/dialog";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { MarkdownEditor } from "../../src/components/markdown/markdown-editor";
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

	it("closes on Escape, and leaves the dialog around it open", async () => {
		const user = userEvent.setup();
		const onOpenChange = vi.fn();
		render(
			<Dialog open onOpenChange={onOpenChange}>
				<DialogContent>
					<DialogTitle>New issue</DialogTitle>
					<MarkdownEditor value={null} attributes={{ "aria-label": "Text" }} />
				</DialogContent>
			</Dialog>,
		);
		await user.click(await screen.findByRole("textbox", { name: "Text" }));
		await user.keyboard("/");
		await screen.findByRole("listbox");

		await user.keyboard("{Escape}");

		expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
		expect(onOpenChange).not.toHaveBeenCalled();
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

describe("a table", () => {
	it("gets a row from its menu", async () => {
		const { user, editor } = await openEditor();
		await user.keyboard("/table{Enter}");

		await user.click(
			await screen.findByRole("button", { name: "Add a row below" }),
		);

		expect(editor.querySelectorAll("tr")).toHaveLength(4);
	});
});
