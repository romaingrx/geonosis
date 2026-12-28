import { Form, MarkdownField, SubmitButton } from "@geonosis/ui/forms";
import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useEffect } from "react";
import { type UseFormReturn, useForm, useWatch } from "react-hook-form";
import { beforeAll, describe, expect, it, vi } from "vitest";

interface Values {
	content: string | null;
}

function Harness({
	initial,
	error,
	onValue,
	expose,
}: {
	initial: string | null;
	error?: string;
	onValue: (value: string | null) => void;
	expose?: (form: UseFormReturn<Values>) => void;
}) {
	const form = useForm<Values>({
		defaultValues: { content: initial },
	});
	expose?.(form);
	onValue(useWatch({ control: form.control, name: "content" }));
	useEffect(() => {
		if (error) form.setError("content", { message: error });
	}, [error, form]);
	return (
		<Form {...form}>
			<MarkdownField<Values> name="content" label="Text" description="Hint" />
		</Form>
	);
}

// The editor loads lazily. A cold import takes longer than a `findBy` wait.
beforeAll(() => import("../../src/components/markdown/markdown-editor"));

describe("MarkdownField", () => {
	it("shows the value of a reset while the editor has the focus", async () => {
		let form: UseFormReturn<Values> | undefined;
		render(
			<Harness
				initial={null}
				onValue={() => {}}
				expose={(exposed) => {
					form = exposed;
				}}
			/>,
		);
		const editor = await screen.findByRole("textbox", { name: "Text" });
		await userEvent.click(editor);
		await userEvent.keyboard("first");
		expect(editor).toHaveTextContent("first");

		act(() => form?.reset({ content: null }));

		await waitFor(() => expect(editor).not.toHaveTextContent("first"));
	});

	it("submits its form on Ctrl+Enter", async () => {
		const submit = vi.fn((event: SubmitEvent) => {
			event.preventDefault();
		});
		render(
			<form onSubmit={(event) => submit(event.nativeEvent)}>
				<Harness initial="Hello" onValue={() => {}} />
				<SubmitButton>Save</SubmitButton>
			</form>,
		);
		const editor = await screen.findByRole("textbox", { name: "Text" });

		await userEvent.click(editor);
		await userEvent.keyboard("{Control>}{Enter}{/Control}");

		expect(submit).toHaveBeenCalledOnce();
		expect(editor).toHaveTextContent("Hello");
	});

	it("names the editor from its label and its description", async () => {
		render(<Harness initial="Hello" onValue={() => {}} />);

		const editor = await screen.findByRole("textbox", { name: "Text" });

		expect(editor).toHaveAccessibleDescription("Hint");
		expect(editor).toHaveAttribute("aria-multiline", "true");
		expect(editor).toHaveAttribute("aria-invalid", "false");
		expect(editor).toHaveTextContent("Hello");
	});

	it("marks the editor invalid on a field error", async () => {
		render(<Harness initial="Hello" error="Too long." onValue={() => {}} />);

		const editor = await screen.findByRole("textbox", { name: "Text" });

		await waitFor(() => expect(editor).toHaveAttribute("aria-invalid", "true"));
		expect(editor).toHaveAccessibleDescription("Hint Too long.");
	});

	it("moves the focus into the editor when the error asks for it", async () => {
		const exposed: { form?: UseFormReturn<Values> } = {};
		render(
			<Harness
				initial={null}
				onValue={() => {}}
				expose={(f) => {
					exposed.form = f;
				}}
			/>,
		);
		const editor = await screen.findByRole("textbox", { name: "Text" });
		const { form } = exposed;
		if (!form) throw new Error("The harness did not expose its form.");

		act(() => {
			form.setError(
				"content",
				{ message: "Write a note." },
				{ shouldFocus: true },
			);
		});

		await waitFor(() => expect(editor).toHaveFocus());
	});

	it("writes the Markdown source of the typed text", async () => {
		const user = userEvent.setup();
		const seen: (string | null)[] = [];
		render(<Harness initial={null} onValue={(value) => seen.push(value)} />);

		await user.type(
			await screen.findByRole("textbox", { name: "Text" }),
			"snake_case",
		);

		expect(seen.at(-1)).toBe("snake\\_case");
	});

	it("writes null for an emptied editor", async () => {
		const user = userEvent.setup();
		const seen: (string | null)[] = [];
		render(<Harness initial="a" onValue={(value) => seen.push(value)} />);

		const editor = await screen.findByRole("textbox", { name: "Text" });
		await user.clear(editor);

		expect(seen.at(-1)).toBeNull();
	});
});
