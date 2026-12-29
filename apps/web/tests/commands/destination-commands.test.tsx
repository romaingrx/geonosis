import { AppCommands } from "@geonosis/ui/commands";
import { BulletListIcon } from "@geonosis/ui/icons";
import { i18n } from "@lingui/core";
import { msg } from "@lingui/core/macro";
import { I18nProvider } from "@lingui/react";
import {
	createMemoryHistory,
	createRootRoute,
	createRoute,
	createRouter,
	RouterContextProvider,
} from "@tanstack/react-router";
import { render } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { catalog } from "../../src/commands/catalog";
import { DestinationCommands } from "../../src/commands/destination-commands";

it("refuses a page that needs a parameter", () => {
	vi.spyOn(console, "error").mockImplementation(() => {});
	const root = createRootRoute({ staticData: { destination: null } });
	const page = createRoute({
		getParentRoute: () => root,
		path: "/things/$id",
		staticData: {
			destination: {
				title: msg`Issues`,
				icon: BulletListIcon,
				command: catalog.commands.global.goToIssues,
			},
		},
	});
	const router = createRouter({
		routeTree: root.addChildren([page]),
		history: createMemoryHistory(),
	});
	expect(() =>
		render(
			<I18nProvider i18n={i18n}>
				<RouterContextProvider router={router}>
					<AppCommands globalScope={catalog.global}>
						<DestinationCommands />
					</AppCommands>
				</RouterContextProvider>
			</I18nProvider>,
		),
	).toThrow('The page "/things/$id" needs a parameter');
});
