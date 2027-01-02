import { type SignInProblem, signInAddress } from "@geonosis/logic/session";
import { Button } from "@geonosis/ui/button";
import { Text } from "@geonosis/ui/components/text";
import { useLingui } from "@lingui/react/macro";

interface SignInWithGitHubProps {
	/** The name that people know the app by. */
	app: string;
	/** The page to open afterwards. */
	returnTo: string;
	problem?: SignInProblem;
}

export function SignInWithGitHub({
	app,
	returnTo,
	problem,
}: SignInWithGitHubProps) {
	const { t } = useLingui();
	const problems: Record<SignInProblem, string> = {
		no_access: t`This GitHub account has no access to ${app}.`,
		cancelled: t`You cancelled the sign-in on GitHub.`,
		expired: t`This sign-in took too long or began in another browser. Try again.`,
		github_failed: t`GitHub did not confirm who you are. Try again in a moment.`,
	};
	return (
		<>
			{problem !== undefined && (
				<Text as="p" role="alert" className="text-center text-destructive">
					{problems[problem]}
				</Text>
			)}
			{/* The server answers it, not the router. */}
			<Button
				render={<a href={signInAddress(returnTo)}>{t`Continue with GitHub`}</a>}
			/>
		</>
	);
}
