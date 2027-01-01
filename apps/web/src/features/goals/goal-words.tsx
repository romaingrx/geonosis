import type { Goal } from "@geonosis/logic/goals";
import { InlineMarkdown, MarkdownView } from "@geonosis/ui/components/markdown";
import { Text } from "@geonosis/ui/components/text";
import { Section } from "@geonosis/ui/patterns/section";
import { useLingui } from "@lingui/react/macro";
import { FactList, FactRow } from "../../components/fact-list";

export function GoalWords({ text }: Pick<Goal, "text">) {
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
					{text.criteria.map(({ id, text: criterion, check }, index) => (
						<FactRow
							key={id}
							mark={
								<Text as="span" tone="muted" tabular>
									{index + 1}
								</Text>
							}
							detail={<InlineMarkdown source={check} />}
						>
							<InlineMarkdown source={criterion} />
						</FactRow>
					))}
				</FactList>
			</Section>
		</div>
	);
}
