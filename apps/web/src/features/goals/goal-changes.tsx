import {
	type CriterionPair,
	type GoalText,
	pairCriteria,
} from "@geonosis/logic/goals";
import { Heading } from "@geonosis/ui/components/heading";
import {
	InlineMarkdownDiff,
	MarkdownDiff,
} from "@geonosis/ui/components/markdown";
import { Text } from "@geonosis/ui/components/text";
import { TextDiff } from "@geonosis/ui/components/text-diff";
import { Section } from "@geonosis/ui/patterns/section";
import { useLingui } from "@lingui/react/macro";
import { FactList, FactRow } from "../../components/fact-list";
import { HORIZONS } from "./horizons";

interface GoalChangesProps {
	before: GoalText;
	after: GoalText;
}

/** All words of a goal, with what was added and removed since an older version. */
export function GoalChanges({ before, after }: GoalChangesProps) {
	const { t, i18n } = useLingui();
	const criteria = t`Criteria of the goal`;
	return (
		<div className="flex flex-col gap-6">
			<Heading size="page">
				<InlineMarkdownDiff before={before.outcome} after={after.outcome} />
			</Heading>
			<MarkdownDiff before={before.why} after={after.why} />
			<Section title={t`Roadmap`} size="group">
				<TextDiff
					before={i18n._(HORIZONS[before.horizon])}
					after={i18n._(HORIZONS[after.horizon])}
				/>
			</Section>
			<Section title={t`Interface`} size="group">
				<MarkdownDiff before={before.interface} after={after.interface} />
			</Section>
			<Section title={criteria} size="group">
				<FactList label={criteria}>
					{pairCriteria(before.criteria, after.criteria).map((pair, index) => (
						<CriterionRow key={pair.id} pair={pair} number={index + 1} />
					))}
				</FactList>
			</Section>
		</div>
	);
}

interface CriterionRowProps {
	pair: CriterionPair;
	number: number;
}

function CriterionRow({ pair: { before, after }, number }: CriterionRowProps) {
	const { t } = useLingui();
	return (
		<FactRow
			mark={
				<Text as="span" tone="muted" tabular>
					{after ? number : null}
				</Text>
			}
			meta={before ? (after ? null : t`Gone`) : t`New`}
			detail={
				<InlineMarkdownDiff
					before={before?.check ?? ""}
					after={after?.check ?? ""}
				/>
			}
		>
			<InlineMarkdownDiff
				before={before?.text ?? ""}
				after={after?.text ?? ""}
			/>
		</FactRow>
	);
}
