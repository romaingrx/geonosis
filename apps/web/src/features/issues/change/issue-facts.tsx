import {
	type ChangeDetails,
	type Issue,
	issueStates,
} from "@geonosis/logic/issues";
import { KeyFact, KeyFacts } from "@geonosis/ui/patterns/detail-layout";
import { Skeleton } from "@geonosis/ui/skeleton";
import { MoneyValue, NoValue } from "@geonosis/ui/value";
import { Trans, useLingui } from "@lingui/react/macro";
import { ISSUE_STATES } from "../issue-state";
import { dollars } from "./dollars";
import { NowFact } from "./now-fact";

interface IssueFactsProps {
	issue: Issue;
	/** Undefined until it is loaded. */
	change: ChangeDetails | undefined;
	isLoading: boolean;
}

/** Where the issue stands, before any detail. */
export function IssueFacts({ issue, change, isLoading }: IssueFactsProps) {
	const { t } = useLingui();
	const missing = isLoading ? <Skeleton className="h-5 w-16" /> : <NoValue />;
	return (
		<KeyFacts>
			<StageFact issue={issue} />
			{change ? (
				<NowFact change={change} />
			) : (
				<KeyFact label={t`Now`} value={missing} />
			)}
			<KeyFact
				label={t`Proven`}
				value={change ? <Proven covers={change.covers} /> : missing}
			/>
			<KeyFact
				label={t`Known cost`}
				value={change ? <KnownCost runs={change.runs} /> : missing}
			/>
		</KeyFacts>
	);
}

function StageFact({ issue: { state } }: { issue: Issue }) {
	const { t, i18n } = useLingui();
	const step = issueStates.indexOf(state) + 1;
	const total = issueStates.length;
	return (
		<KeyFact
			label={t`Stage`}
			value={i18n._(ISSUE_STATES[state].label)}
			hint={state === "closed" ? null : t`Step ${step} of ${total}`}
		/>
	);
}

function Proven({ covers }: Pick<ChangeDetails, "covers">) {
	const total = covers.length;
	if (total === 0) return <NoValue />;
	const proven = covers.filter((cover) => cover.is_proven).length;
	return (
		<Trans>
			{proven} of {total}
		</Trans>
	);
}

function KnownCost({ runs }: Pick<ChangeDetails, "runs">) {
	const costs = runs.flatMap(({ cost_micro_usd: cost }) => cost ?? []);
	if (costs.length === 0) return <NoValue />;
	const total = costs.reduce((sum, cost) => sum + cost, 0);
	return <MoneyValue value={dollars(total)} currency="USD" />;
}
