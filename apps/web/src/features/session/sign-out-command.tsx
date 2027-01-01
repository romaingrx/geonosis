import { displayableErrorText } from "@geonosis/logic/errors";
import { signOutMutation } from "@geonosis/logic/session";
import { scopeCommand, useRegisterCommand } from "@geonosis/ui/commands";
import { SignOutIcon } from "@geonosis/ui/icons";
import { toast } from "@geonosis/ui/lib/toast";
import { useLingui } from "@lingui/react/macro";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { catalog } from "../../commands/catalog";
import { useApiClient } from "../../use-api-client";

export function SignOutCommand() {
	const client = useApiClient();
	const { t } = useLingui();
	const navigate = useNavigate();
	const { mutate } = useMutation(signOutMutation(client, useQueryClient()));
	useRegisterCommand(
		scopeCommand(catalog.global, catalog.commands.global.signOut, {
			label: t`Sign out`,
			icon: SignOutIcon,
			run: () =>
				mutate(undefined, {
					onSuccess: () => void navigate({ to: "/sign-in" }),
					onError: (error) => toast.error(displayableErrorText(error)),
				}),
		}),
	);
	return null;
}
