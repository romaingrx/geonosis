import type { ChangeDetails, Issue } from "@geonosis/logic/issues";
import { PropertyChip, PropertyChips } from "@geonosis/ui/components/property";
import { TruncatedText } from "@geonosis/ui/value";
import { useLingui } from "@lingui/react/macro";
import { Link } from "@tanstack/react-router";
import { CommitValue } from "../../../components/commit-value";

interface IssuePropertiesProps {
	issue: Issue;
	/** Undefined until it is loaded. */
	change: ChangeDetails | undefined;
}

export function IssueProperties({ issue, change }: IssuePropertiesProps) {
	const { t } = useLingui();
	return (
		<PropertyChips>
			<PropertyChip label={t`Product`}>
				<TruncatedText text={issue.product} />
			</PropertyChip>
			<PropertyChip label={t`Owner`}>
				<TruncatedText text={issue.owner} />
			</PropertyChip>
			{issue.goal === null ? null : (
				<PropertyChip label={t`Goal`}>
					<Link
						to="/goals/$number"
						params={{ number: issue.goal }}
						className="underline"
					>{`#${issue.goal}`}</Link>
				</PropertyChip>
			)}
			{change?.proof?.code.map(({ repo, commit }) => (
				<PropertyChip key={repo} label={t`Commit`}>
					<span className="flex min-w-0 items-center gap-1.5">
						<CommitValue commit={commit} />
						<TruncatedText text={repo} />
					</span>
				</PropertyChip>
			))}
		</PropertyChips>
	);
}
