import { isNotSignedInError } from "@geonosis/logic/errors";
import {
	sessionQueryOptions,
	signInSearchSchema,
} from "@geonosis/logic/session";
import { createFileRoute, redirect } from "@tanstack/react-router";
import { StartError } from "../components/start-error";
import { SignInPage } from "../features/session/sign-in-page";

export const Route = createFileRoute("/sign-in")({
	staticData: { destination: null },
	validateSearch: signInSearchSchema,
	beforeLoad: async ({ context: { client, queryClient }, search }) => {
		try {
			await queryClient.query({
				...sessionQueryOptions(client),
				staleTime: "static",
			});
		} catch (error) {
			if (isNotSignedInError(error)) return;
			throw error;
		}
		throw redirect({ href: search.return_to ?? "/", replace: true });
	},
	component: SignInRoute,
	errorComponent: StartError,
});

function SignInRoute() {
	const { return_to, problem } = Route.useSearch();
	return <SignInPage returnTo={return_to} problem={problem} />;
}
