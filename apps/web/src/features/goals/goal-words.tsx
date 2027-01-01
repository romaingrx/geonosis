import type { Goal } from "@geonosis/logic/goals";
import { InlineMarkdown, MarkdownView } from "@geonosis/ui/components/markdown";
import { Text } from "@geonosis/ui/components/text";
import { Section } from "@geonosis/ui/patterns/section";
import { useLingui } from "@lingui/react/macro";
import { Fragment, type ReactNode } from "react";
import {
	FactList,
	FactRow,
	type FactRowSlots,
} from "../../components/fact-list";

type Criterion = Goal["text"]["criteria"][number];

interface GoalWordsProps extends Pick<Goal, "text"> {
	/** Adds something to the row of a criterion. */
	renderCriterion?: (
		criterion: Criterion,
		row: (slots: FactRowSlots) => ReactNode,
	) => ReactNode;
}

export function GoalWords({ text, renderCriterion }: GoalWordsProps) {
	const { t } = useLingui();
	const criteria = t`Criteria of the goal`;
	return (
		<div className="flex flex-col gap-6">
			<MarkdownView source={text.why} />
			{text.interface === "" ? (
				<Section title={t`Interface`} empty />
			) : (
				<Section title={t`Interface`} size="group">
					<MarkdownView source={text.interface} />
				</Section>
			)}
			<Section title={criteria} size="group">
				<FactList label={criteria}>
					{text.criteria.map((criterion, index) => {
						const row = (slots?: FactRowSlots) => (
							<FactRow
								mark={
									<Text as="span" tone="muted" tabular>
										{index + 1}
									</Text>
								}
								detail={<InlineMarkdown source={criterion.check} />}
								{...slots}
							>
								<InlineMarkdown source={criterion.text} />
							</FactRow>
						);
						return (
							<Fragment key={criterion.id}>
								{renderCriterion ? renderCriterion(criterion, row) : row()}
							</Fragment>
						);
					})}
				</FactList>
			</Section>
		</div>
	);
}
