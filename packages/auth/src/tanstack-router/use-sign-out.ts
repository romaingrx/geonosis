import type { Client } from "@geonosis/api/client";
import { displayableErrorText } from "@geonosis/logic/errors";
import { signOutMutation } from "@geonosis/logic/session";
import { toast } from "@geonosis/ui/lib/toast";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { AUTH_PATHS } from "../paths";

export function useSignOut(client: Client): () => void {
	const navigate = useNavigate();
	const { mutate } = useMutation(signOutMutation(client, useQueryClient()));
	return () =>
		mutate(undefined, {
			onSuccess: () => void navigate({ to: AUTH_PATHS.signIn }),
			onError: (error) => toast.error(displayableErrorText(error)),
		});
}
