import { type Run, costsOf } from "@geonosis/logic/issues";
import {
	PropertyGroup,
	PropertyRow,
} from "@geonosis/ui/patterns/property-group";
import { MoneyValue } from "@geonosis/ui/value";
import { useLingui } from "@lingui/react/macro";
import { JOBS } from "../run-labels";
import { dollars } from "./dollars";

/** What its runs cost, as far as they said it. */
export function IssueCost({ runs }: { runs: ReadonlyArray<Run> }) {
	const { t, i18n } = useLingui();
	const costs = costsOf(runs);
	const total = costs.reduce((sum, { microUsd }) => sum + microUsd, 0);
	if (costs.length === 0) return null;
	return (
		<PropertyGroup title={t`Known cost`}>
			{costs.map(({ job, microUsd }) => (
				<PropertyRow key={job} end={<Cost microUsd={microUsd} />}>
					{i18n._(JOBS[job])}
				</PropertyRow>
			))}
			{costs.length === 1 ? null : (
				<PropertyRow
					end={
						<span className="text-foreground">
							<Cost microUsd={total} />
						</span>
					}
				>
					{t`Total`}
				</PropertyRow>
			)}
		</PropertyGroup>
	);
}

const Cost = ({ microUsd }: { microUsd: number }) => (
	<MoneyValue value={dollars(microUsd)} currency="USD" />
);
