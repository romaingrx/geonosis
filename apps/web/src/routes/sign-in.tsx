import { SignInWithGitHub } from "@geonosis/auth/components";
import { requireNobody } from "@geonosis/auth/tanstack-router";
import { signInSearchSchema } from "@geonosis/logic/session";
import { useLingui } from "@lingui/react/macro";
import { createFileRoute } from "@tanstack/react-router";
import { StartError } from "../components/start-error";
import { StartPage } from "../components/start-page";

export const Route = createFileRoute("/sign-in")({
	staticData: { destination: null },
	validateSearch: signInSearchSchema,
	beforeLoad: requireNobody,
	component: SignInRoute,
	errorComponent: StartError,
});

function SignInRoute() {
	const { t } = useLingui();
	const { return_to, problem } = Route.useSearch();
	return (
		<StartPage title={t`Sign in`}>
			<SignInWithGitHub app="Geonosis" returnTo={return_to} problem={problem} />
		</StartPage>
	);
}
