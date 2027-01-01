import { SettingsIcon } from "@geonosis/ui/icons";
import { msg } from "@lingui/core/macro";
import { createFileRoute, redirect } from "@tanstack/react-router";
import { catalog } from "../../../commands/catalog";

export const Route = createFileRoute("/_app/settings/")({
	staticData: {
		destination: {
			title: msg`Settings`,
			icon: SettingsIcon,
			command: catalog.commands.global.goToSettings,
		},
	},
	beforeLoad: () => {
		throw redirect({ to: "/settings/preferences", replace: true });
	},
});
