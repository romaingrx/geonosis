import { createClient } from "@geonosis/api/client";
import { operations } from "@geonosis/api/contract";
import { handleListVersions, handleSaveVersion } from "@geonosis/api/msw";
import { setupMswServer } from "@geonosis/api/testing/node";
import { i18n } from "@geonosis/i18n";
import { errorResponse } from "@geonosis/logic/testing";
import { TextDiff } from "@geonosis/ui/components/text-diff";
import { Form, MarkdownField, useZodForm } from "@geonosis/ui/forms";
import { UIProvider } from "@geonosis/ui/providers/ui-provider";
import { I18nProvider } from "@lingui/react";
import { QueryClientProvider, useSuspenseQuery } from "@tanstack/react-query";
import {
	createMemoryHistory,
	createRootRouteWithContext,
	createRouter,
	RouterProvider,
} from "@tanstack/react-router";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { HttpResponse } from "msw";
import { useState } from "react";
import { expect, it } from "vitest";
import { z } from "zod";
import {
	DocumentEditor,
	useNewVersion,
	VersionWindow,
	VersionsList,
} from "../../src/features/documents/embeds";
import { createQueryClient } from "../../src/query-client";
import type { RouterContext } from "../../src/router-context";

const server = setupMswServer({ operations, handlers: [] });

const NOTE = "0198c0de-0000-7000-8000-000000000009";
const KEY = ["note"];

const noteSchema = z.object({ note: z.string() });

/** A page for a kind of document that the app does not have. */
function NotePage() {
	const { data: notes } = useSuspenseQuery<readonly string[]>({
		queryKey: KEY,
		queryFn: () => [...saved],
	});
	const [hasHistory, setHasHistory] = useState(false);
	const newest = { number: notes.length, content: notes.at(-1) ?? "" };
	const { read, save, state } = useNewVersion({
		document: NOTE,
		newest,
		shownBy: [KEY],
	});
	const form = useZodForm(noteSchema, { note: newest.content });
	return (
		<>
			<VersionsList
				document={NOTE}
				renderLink={(number, label) => (
					<a href={`/notes/9?version=${number}`}>{label}</a>
				)}
			/>
			{hasHistory ? (
				<VersionWindow
					title="History of note 9"
					version={noteVersion(2)}
					before={noteVersion(1)}
					newest={newest.number}
					list={null}
					onClose={() => setHasHistory(false)}
					onRestore={() => setHasHistory(false)}
					renderWords={(words) => <p>{words}</p>}
					renderChanges={(before, after) => (
						<TextDiff before={before} after={after} />
					)}
				/>
			) : (
				<button type="button" onClick={() => setHasHistory(true)}>
					History
				</button>
			)}
			<Form {...form}>
				<DocumentEditor
					document={NOTE}
					newest={newest.number}
					state={state}
					title="Edit note"
					saveLabel="Save note"
					properties={null}
					comparison={<TextDiff before={read} after={newest.content} />}
					notice={null}
					isDirty={form.formState.isDirty}
					onSubmit={(event) =>
						void form.handleSubmit(({ note }) =>
							// The API has no notes, so a description carries this one.
							save(
								{ kind: "description", content: { text: note } },
								() => undefined,
							),
						)(event)
					}
					onClose={() => undefined}
				>
					<MarkdownField<z.input<typeof noteSchema>> name="note" label="Note" />
				</DocumentEditor>
			</Form>
		</>
	);
}

const saved = ["Buy milk"];

const noteVersion = (number: number) => ({
	info: { number, by: "ada", at: "2026-12-22T10:00:00Z" },
	content: { content: saved[number - 1] ?? "" },
});

it("edits a document of another kind, and shows its versions", async () => {
	const user = userEvent.setup();
	server.use(
		handleListVersions(() =>
			HttpResponse.json({
				items: saved
					.map((_, index) => ({
						number: index + 1,
						by: index === 1 ? "grace" : "ada",
						at: "2026-12-22T10:00:00Z",
					}))
					.toReversed(),
			}),
		),
		handleSaveVersion(async ({ request }) => {
			const { read, content } = await request.json();
			if (read !== saved.length) return errorResponse("outdated");
			if (content.kind === "description") saved.push(content.content.text);
			return HttpResponse.json({ number: saved.length });
		}),
	);
	const queryClient = createQueryClient();
	const router = createRouter({
		routeTree: createRootRouteWithContext<RouterContext>()({
			staticData: { destination: null },
			component: NotePage,
		}),
		context: {
			client: createClient({ baseUrl: "http://geonosis.test" }),
			queryClient,
		},
		history: createMemoryHistory(),
	});
	render(
		<I18nProvider i18n={i18n}>
			<QueryClientProvider client={queryClient}>
				<UIProvider
					theme="light"
					onThemeChange={() => undefined}
					renderNavigationBlocker={() => null}
				>
					<RouterProvider router={router} />
				</UIProvider>
			</QueryClientProvider>
		</I18nProvider>,
	);
	const note = await screen.findByRole("textbox", { name: "Note" });
	await user.clear(note);
	await user.type(note, "Buy tea");
	saved.push("Buy bread");
	const save = screen.getByRole("button", { name: /^Save note/ });
	await user.click(save);
	expect(await screen.findByText("grace saved version 2")).toBeVisible();
	expect(screen.getByRole("deletion")).toHaveTextContent("milk");
	expect(note).toHaveTextContent("Buy tea");
	await user.click(
		screen.getByRole("button", { name: "Continue with my words" }),
	);
	await user.click(save);
	expect(
		await screen.findByRole("link", { name: "Version 3" }),
	).toHaveAttribute("href", "/notes/9?version=3");
	expect(saved).toEqual(["Buy milk", "Buy bread", "Buy tea"]);
	await user.click(screen.getByRole("button", { name: "History" }));
	const history = within(
		await screen.findByRole("dialog", { name: "History of note 9" }),
	);
	expect(history.getByRole("deletion")).toHaveTextContent("milk");
	expect(history.getByRole("insertion")).toHaveTextContent("bread");
});
