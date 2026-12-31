import type { Goal } from "@geonosis/logic/goals";
import { Text } from "@geonosis/ui/components/text";
import { textVariants } from "@geonosis/ui/lib/typography";
import { Section } from "@geonosis/ui/patterns/section";
import { ProseValue } from "@geonosis/ui/value";
import { useLingui } from "@lingui/react/macro";
import { FactList, FactRow } from "../../components/fact-list";

const PROSE = textVariants({ leading: "prose" });

export function GoalWords({ text }: Pick<Goal, "text">) {
	const { t } = useLingui();
	const criteria = t`Criteria of the goal`;
	return (
		<div className="flex flex-col gap-6">
			<ProseValue text={text.why} className={PROSE} />
			{text.interface === "" ? (
				<Section title={t`Interface`} empty />
			) : (
				<Section title={t`Interface`} size="group">
					<ProseValue text={text.interface} className={PROSE} />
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
							detail={check}
						>
							{criterion}
						</FactRow>
					))}
				</FactList>
			</Section>
		</div>
	);
}
