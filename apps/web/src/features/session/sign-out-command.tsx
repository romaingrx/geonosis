import type { Client } from "@geonosis/api/client";
import { useSignOut } from "@geonosis/auth/tanstack-router";
import { scopeCommand, useRegisterCommand } from "@geonosis/ui/commands";
import { SignOutIcon } from "@geonosis/ui/icons";
import { useLingui } from "@lingui/react/macro";
import { catalog } from "../../commands/catalog";

interface SignOutCommandProps {
	client: Client;
	forget: () => void;
}

export function SignOutCommand({ client, forget }: SignOutCommandProps) {
	const { t } = useLingui();
	const signOut = useSignOut(client, forget);
	useRegisterCommand(
		scopeCommand(catalog.global, catalog.commands.global.signOut, {
			label: t`Sign out`,
			icon: SignOutIcon,
			run: signOut,
		}),
	);
	return null;
}
