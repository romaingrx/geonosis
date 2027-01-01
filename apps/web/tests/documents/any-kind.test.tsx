import { createClient } from "@geonosis/api/client";
import { operations } from "@geonosis/api/contract";
import { handleListVersions } from "@geonosis/api/msw";
import { setupMswServer } from "@geonosis/api/testing/node";
import { i18n } from "@geonosis/i18n";
import { TextDiff } from "@geonosis/ui/components/text-diff";
import { Form, MarkdownField, useZodForm } from "@geonosis/ui/forms";
import { UIProvider } from "@geonosis/ui/providers/ui-provider";
import { I18nProvider } from "@lingui/react";
import { QueryClientProvider } from "@tanstack/react-query";
import {
	createMemoryHistory,
	createRootRouteWithContext,
	createRouter,
	RouterProvider,
} from "@tanstack/react-router";
import { render, screen, within } from "@testing-library/react";
import { expect, it } from "vitest";
import { z } from "zod";
import {
	CompareWith,
	NewerVersion,
	VersionsList,
} from "../../src/features/documents/embeds";
import { createQueryClient } from "../../src/query-client";
import type { RouterContext } from "../../src/router-context";

const server = setupMswServer({ operations, handlers: [] });

const NOTE = "0198c0de-0000-7000-8000-000000000009";

/** A page for a kind of document that the app does not have. */
function NotePage() {
	const form = useZodForm(z.object({ note: z.string().nullable() }), {
		note: "Buy milk",
	});
	return (
		<>
			<VersionsList
				document={NOTE}
				renderLink={(number, label) => (
					<a href={`/notes/9?version=${number}`}>{label}</a>
				)}
			/>
			<CompareWith
				document={NOTE}
				number={2}
				value={1}
				onChange={() => undefined}
			/>
			<NewerVersion document={NOTE} number={2} onContinue={() => undefined}>
				<TextDiff before="Buy milk" after="Buy bread" />
			</NewerVersion>
			<Form {...form}>
				<MarkdownField<{ note: string | null }> name="note" label="Note" />
			</Form>
		</>
	);
}

it("shows the versions, the comparison and the editor of another kind", async () => {
	server.use(
		handleListVersions({
			body: {
				items: [
					{ number: 2, by: "grace", at: "2026-12-22T10:00:00Z" },
					{ number: 1, by: "ada", at: "2026-12-21T10:00:00Z" },
				],
			},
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
	const list = await screen.findByRole("list", { name: "Versions" });
	expect(within(list).getByRole("link", { name: "Version 1" })).toHaveAttribute(
		"href",
		"/notes/9?version=1",
	);
	expect(screen.getByRole("combobox", { name: "Compare with" })).toBeVisible();
	expect(screen.getByText("grace saved version 2")).toBeVisible();
	expect(screen.getByRole("deletion")).toHaveTextContent("milk");
	expect(
		await screen.findByRole("textbox", { name: "Note" }),
	).toHaveTextContent("Buy milk");
});
