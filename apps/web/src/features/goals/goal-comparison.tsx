import {
	compareCriteria,
	type CriterionDifference,
	type GoalText,
} from "@geonosis/logic/goals";
import { InlineMarkdown } from "@geonosis/ui/components/markdown";
import { Text } from "@geonosis/ui/components/text";
import { TextDiff } from "@geonosis/ui/components/text-diff";
import { CreateIcon, EditIcon, MinusIcon } from "@geonosis/ui/icons";
import { textVariants } from "@geonosis/ui/lib/typography";
import { Section } from "@geonosis/ui/patterns/section";
import { useLingui } from "@lingui/react/macro";
import { FactList, FactRow } from "../../components/fact-list";
import { HORIZONS } from "./horizons";

interface GoalComparisonProps {
	before: GoalText;
	after: GoalText;
}

/** Only what differs between two versions of a goal. */
export function GoalComparison({ before, after }: GoalComparisonProps) {
	const { t, i18n } = useLingui();
	const texts = [
		{ title: t`Outcome`, before: before.outcome, after: after.outcome },
		{ title: t`Why`, before: before.why, after: after.why },
		{
			title: t`Roadmap`,
			before: i18n._(HORIZONS[before.horizon]),
			after: i18n._(HORIZONS[after.horizon]),
		},
		{ title: t`Interface`, before: before.interface, after: after.interface },
	].filter((text) => text.before !== text.after);
	const criteria = compareCriteria(before.criteria, after.criteria).filter(
		({ kind }) => kind !== "same",
	);
	if (texts.length === 0 && criteria.length === 0) {
		return (
			<Text as="p" tone="muted">
				{t`Both versions have the same words.`}
			</Text>
		);
	}
	const criteriaTitle = t`Criteria of the goal`;
	return (
		<div className="flex flex-col gap-6">
			{texts.map(({ title, ...words }) => (
				<Section key={title} title={title} size="group">
					<TextDiff {...words} className={textVariants({ leading: "prose" })} />
				</Section>
			))}
			{criteria.length === 0 ? null : (
				<Section title={criteriaTitle} size="group">
					<FactList label={criteriaTitle}>
						{criteria.map((difference) => (
							<CriterionRow key={difference.id} difference={difference} />
						))}
					</FactList>
				</Section>
			)}
		</div>
	);
}

function CriterionRow({ difference }: { difference: CriterionDifference }) {
	const { t } = useLingui();
	switch (difference.kind) {
		case "changed": {
			const { before, after } = difference;
			return (
				<FactRow
					mark={<EditIcon className="size-4 text-muted-foreground" />}
					meta={t`Changed`}
					detail={<TextDiff before={before.check} after={after.check} />}
				>
					<TextDiff before={before.text} after={after.text} />
				</FactRow>
			);
		}
		case "gone":
			return (
				<FactRow
					mark={<MinusIcon className="size-4 text-muted-foreground" />}
					meta={t`Gone`}
					detail={<InlineMarkdown source={difference.before.check} />}
				>
					<InlineMarkdown source={difference.before.text} />
				</FactRow>
			);
		case "new":
		case "same":
			return (
				<FactRow
					mark={<CreateIcon className="size-4 text-primary" />}
					meta={t`New`}
					detail={<InlineMarkdown source={difference.after.check} />}
				>
					<InlineMarkdown source={difference.after.text} />
				</FactRow>
			);
	}
}
