import type { Goal } from "@geonosis/logic/goals";
import { Text } from "@geonosis/ui/components/text";
import { Section } from "@geonosis/ui/patterns/section";
import { useLingui } from "@lingui/react/macro";
import { FactList, FactRow } from "../../components/fact-list";

export function GoalWords({ text }: Pick<Goal, "text">) {
	const { t } = useLingui();
	const criteria = t`What must be true`;
	return (
		<>
			<Section title={t`Why`}>
				<Words>{text.why}</Words>
			</Section>
			{text.interface === "" ? (
				<Section title={t`Interface`} empty />
			) : (
				<Section title={t`Interface`}>
					<Words>{text.interface}</Words>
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

function Words({ children }: { children: string }) {
	return (
		<Text
			as="p"
			leading="prose"
			className="wrap-break-word whitespace-pre-line"
		>
			{children}
		</Text>
	);
}
