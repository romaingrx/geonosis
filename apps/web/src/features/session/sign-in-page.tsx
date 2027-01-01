import { type SignInProblem, signInAddress } from "@geonosis/logic/session";
import { Button } from "@geonosis/ui/button";
import { Text } from "@geonosis/ui/components/text";
import type { MessageDescriptor } from "@lingui/core";
import { msg } from "@lingui/core/macro";
import { useLingui } from "@lingui/react/macro";
import { StartPage } from "../../components/start-page";

const PROBLEMS: Record<SignInProblem, MessageDescriptor> = {
	no_access: msg`This GitHub account has no access to Geonosis.`,
	cancelled: msg`You cancelled the sign-in on GitHub.`,
	expired: msg`This sign-in took too long or began in another browser. Try again.`,
	github_failed: msg`GitHub did not confirm who you are. Try again in a moment.`,
};

interface SignInPageProps {
	returnTo?: string;
	problem?: SignInProblem;
}

export function SignInPage({ returnTo, problem }: SignInPageProps) {
	const { t, i18n } = useLingui();
	return (
		<StartPage title={t`Sign in`}>
			{problem !== undefined && (
				<Text as="p" role="alert" className="text-center text-destructive">
					{i18n._(PROBLEMS[problem])}
				</Text>
			)}
			{/* The server answers it, not the router. */}
			<Button
				render={<a href={signInAddress(returnTo)}>{t`Continue with GitHub`}</a>}
			/>
		</StartPage>
	);
}
