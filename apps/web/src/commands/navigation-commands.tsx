import { scopeCommand, useRegisterCommand } from "@geonosis/ui/commands";
import { useNavigate } from "@tanstack/react-router";
import { catalog } from "./catalog";

/** The commands that go to a page. They work on every page. */
export function NavigationCommands() {
	const navigate = useNavigate();
	useRegisterCommand(
		scopeCommand(catalog.global, catalog.commands.global.goToIssues, {
			run: () => navigate({ to: "/issues" }),
		}),
	);
	return null;
}
