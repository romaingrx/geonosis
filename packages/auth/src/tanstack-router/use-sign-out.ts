import type { Client } from "@geonosis/api/client";
import { displayableErrorText } from "@geonosis/logic/errors";
import { signOutMutation } from "@geonosis/logic/session";
import { toast } from "@geonosis/ui/lib/toast";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { AUTH_PATHS } from "../paths";

/** `forget` empties what the app itself keeps of the person. */
export function useSignOut(client: Client, forget: () => void): () => void {
	const navigate = useNavigate();
	const signOut = signOutMutation(client, useQueryClient());
	const { mutate } = useMutation({
		...signOut,
		// Here, because it also runs when a refresh opened the sign-in page first.
		onSuccess: (...saved) => {
			signOut.onSuccess(...saved);
			forget();
		},
	});
	return () =>
		mutate(undefined, {
			onSuccess: () => void navigate({ to: AUTH_PATHS.signIn }),
			onError: (error) => toast.error(displayableErrorText(error)),
		});
}
