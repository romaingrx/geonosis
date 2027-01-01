import { useSignOut } from "@geonosis/auth/tanstack-router";
import { scopeCommand, useRegisterCommand } from "@geonosis/ui/commands";
import { SignOutIcon } from "@geonosis/ui/icons";
import { useLingui } from "@lingui/react/macro";
import { catalog } from "../../commands/catalog";
import { useApiClient } from "../../use-api-client";

export function SignOutCommand() {
	const client = useApiClient();
	const { t } = useLingui();
	const signOut = useSignOut(client);
	useRegisterCommand(
		scopeCommand(catalog.global, catalog.commands.global.signOut, {
			label: t`Sign out`,
			icon: SignOutIcon,
			run: signOut,
		}),
	);
	return null;
}
