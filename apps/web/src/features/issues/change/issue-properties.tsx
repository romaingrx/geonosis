import type { ChangeDetails, Issue } from "@geonosis/logic/issues";
import { PropertyChip, PropertyChips } from "@geonosis/ui/components/property";
import { MoneyValue, TruncatedText } from "@geonosis/ui/value";
import { Trans, useLingui } from "@lingui/react/macro";
import { Link } from "@tanstack/react-router";
import { CommitValue } from "../../../components/commit-value";
import { dollars } from "./dollars";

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
			{change ? <ChangeProperties change={change} /> : null}
		</PropertyChips>
	);
}

function ChangeProperties({ change }: { change: ChangeDetails }) {
	const { t } = useLingui();
	const { covers, decisions, proof, runs } = change;
	const proven = covers.filter((cover) => cover.is_proven).length;
	const total = covers.length;
	const asked = new Set(
		decisions.flatMap(({ state }) =>
			state.kind === "open" ? [state.asked] : [],
		),
	);
	const costs = runs.flatMap(({ cost_micro_usd: cost }) => cost ?? []);
	return (
		<>
			{asked.size === 0 ? null : (
				<PropertyChip label={t`Waits for`}>
					<TruncatedText text={[...asked].join(", ")} />
				</PropertyChip>
			)}
			{total === 0 ? null : (
				<PropertyChip label={t`Proven`}>
					<Trans>
						{proven} of {total}
					</Trans>
				</PropertyChip>
			)}
			{proof?.code.map(({ repo, commit }) => (
				<PropertyChip key={repo} label={t`Commit`}>
					<span className="flex min-w-0 items-center gap-1.5">
						<CommitValue commit={commit} />
						<TruncatedText text={repo} />
					</span>
				</PropertyChip>
			))}
			{costs.length === 0 ? null : (
				<PropertyChip label={t`Known cost`}>
					<MoneyValue
						value={dollars(costs.reduce((sum, cost) => sum + cost, 0))}
						currency="USD"
					/>
				</PropertyChip>
			)}
		</>
	);
}
