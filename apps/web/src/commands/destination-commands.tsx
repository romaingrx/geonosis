import { commandSpec, useRegisterCommands } from "@geonosis/ui/commands";
import { useLingui } from "@lingui/react/macro";
import { useNavigate } from "@tanstack/react-router";
import { catalog } from "./catalog";
import { useDestinations } from "./use-destinations";

export function DestinationCommands() {
	const { i18n } = useLingui();
	const navigate = useNavigate();
	useRegisterCommands(
		catalog.global,
		useDestinations().map(({ to, title, icon, command }) =>
			commandSpec(catalog.global, command, {
				label: i18n._(title),
				icon,
				run: () => navigate({ to }),
			}),
		),
	);
	return null;
}
