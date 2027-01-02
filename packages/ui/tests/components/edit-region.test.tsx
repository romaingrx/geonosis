import { EditRegion } from "@geonosis/ui/components/edit-region";
import { AnnotatedProse } from "@geonosis/ui/components/text-notes";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createRef, useState } from "react";
import { describe, expect, it, vi } from "vitest";

function setup() {
	const onEdit = vi.fn<() => void>();
	render(
		<EditRegion onEdit={onEdit}>
			<p>Some words</p>
			<a href="#there">The plan</a>
		</EditRegion>,
	);
	return { onEdit, user: userEvent.setup() };
}

describe("EditRegion", () => {
	it("starts an edit on a click on the text", async () => {
		const { onEdit, user } = setup();
		await user.click(screen.getByText("Some words"));
		expect(onEdit).toHaveBeenCalledOnce();
	});

	it("leaves a link alone", async () => {
		const { onEdit, user } = setup();
		await user.click(screen.getByRole("link"));
		expect(onEdit).not.toHaveBeenCalled();
	});

	it("leaves a note in the text alone", async () => {
		const quote = { exact: "words", prefix: "", suffix: "" };
		const note = {
			key: "1",
			quote,
			beside: { label: "1 note", marker: "1", content: <p>A note</p> },
		};
		function Text() {
			const [opened, setOpened] = useState<string | null>(null);
			return (
				<AnnotatedProse
					region={createRef()}
					source="Some words"
					notes={[note]}
					opened={opened}
					onOpenedChange={setOpened}
				/>
			);
		}
		const onEdit = vi.fn<() => void>();
		render(
			<EditRegion onEdit={onEdit}>
				<Text />
			</EditRegion>,
		);
		await userEvent.click(screen.getByText("words"));
		await userEvent.click(await screen.findByText("A note"));
		expect(onEdit).not.toHaveBeenCalled();
	});

	it("leaves a person who selects words alone", async () => {
		const { onEdit, user } = setup();
		const text = screen.getByText("Some words");
		await user.pointer([
			{ keys: "[MouseLeft>]", target: text, offset: 0 },
			{ target: text, offset: 4 },
			{ keys: "[/MouseLeft]" },
		]);
		expect(window.getSelection()?.toString()).toBe("Some");
		expect(onEdit).not.toHaveBeenCalled();
	});
});
