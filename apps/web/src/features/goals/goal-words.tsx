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
		<>
			<Section title={t`Why`}>
				<ProseValue text={text.why} className={PROSE} />
			</Section>
			{text.interface === "" ? (
				<Section title={t`Interface`} empty />
			) : (
				<Section title={t`Interface`}>
					<ProseValue text={text.interface} className={PROSE} />
				</Section>
			)}
			<Section title={criteria}>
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
		</>
	);
}
