import {
	gitHubCommitUrl,
	type LastBuild,
	type OriginCommit,
	type OriginIssue,
} from "@geonosis/logic/issues";
import { ExternalLink } from "@geonosis/ui/components/external-link";
import { InlineMarkdown } from "@geonosis/ui/components/markdown";
import { inlineLinkClass, textVariants } from "@geonosis/ui/lib/typography";
import { cn } from "@geonosis/ui/lib/utils";
import { Plural, Trans } from "@lingui/react/macro";
import { Link } from "@tanstack/react-router";
import { CommitValue } from "../../../components/commit-value";
import { LiveCodeLink } from "./live-code-link";

export function IssueName({ issue }: { issue: OriginIssue }) {
	return (
		<Link
			to="/issues/$number"
			params={{ number: issue.number }}
			className={cn(
				textVariants({ weight: "medium" }),
				inlineLinkClass,
				"touch-hit-area relative",
			)}
		>
			#{issue.number} <InlineMarkdown source={issue.title} />
		</Link>
	);
}

export function GoalFact({ goal }: { goal: number | null }) {
	return goal === null ? (
		<Trans>No goal</Trans>
	) : (
		<Link
			to="/goals/$number"
			params={{ number: goal }}
			className={cn(
				inlineLinkClass,
				"touch-hit-area relative text-foreground underline",
			)}
		>
			<Trans>Goal #{goal}</Trans>
		</Link>
	);
}

/** Nobody knows which of several builds wrote the line. */
export function BuildFact({
	issue,
	build: { run, number },
}: {
	issue: number;
	build: LastBuild;
}) {
	return (
		<LiveCodeLink issue={issue} run={run}>
			<span className="underline">
				<Plural value={number} one="Its build" other="Last of # builds" />
			</span>
		</LiveCodeLink>
	);
}

export function CommitFact({
	repo,
	commit,
}: {
	repo: string;
	commit: OriginCommit["commit"];
}) {
	return (
		<ExternalLink href={gitHubCommitUrl(repo, commit)}>
			<CommitValue commit={commit} />
		</ExternalLink>
	);
}
