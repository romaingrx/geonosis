import type { Goal } from "@geonosis/logic/goals";
import { EditRegion } from "@geonosis/ui/components/edit-region";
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

import type { GoalTextField } from "./goal-fields";

type Criterion = Goal["text"]["criteria"][number];

interface GoalWordsProps extends Pick<Goal, "text"> {
	/** Adds something to the row of a criterion. */
	renderCriterion?: (
		criterion: Criterion,
		row: (slots: FactRowSlots) => ReactNode,
	) => ReactNode;
	/** Shows the reason or the interface, also an empty one. */
	renderText?: (field: "why" | "interface") => ReactNode;
	/** A click on a text starts to edit it. Without it, a person can only read. */
	onEdit?: (field: GoalTextField) => void;
	/** After the reason, before what the goal asks for. */
	children?: ReactNode;
}

export function GoalWords({
	text,
	renderCriterion,
	renderText,
	onEdit,
	children,
}: GoalWordsProps) {
	const { t } = useLingui();
	const editable = (field: GoalTextField, shown: ReactNode) =>
		onEdit ? (
			<EditRegion onEdit={() => onEdit(field)}>{shown}</EditRegion>
		) : (
			shown
		);
	const criteria = t`Criteria of the goal`;
	return (
		<div className="flex flex-col gap-9">
			{editable(
				"why",
				renderText?.("why") ?? <MarkdownView source={text.why} />,
			)}
			{children}
			{text.interface === "" ? (
				<div>
					<Section title={t`Interface`} empty />
					{renderText?.("interface")}
				</div>
			) : (
				<Section title={t`Interface`}>
					{editable(
						"interface",
						renderText?.("interface") ?? (
							<MarkdownView source={text.interface} />
						),
					)}
				</Section>
			)}
			<Section title={criteria}>
				<FactList label={criteria}>
					{text.criteria.map((criterion, index) => {
						const row = (slots?: FactRowSlots) => (
							<FactRow
								mark={
									<Text as="span" tone="muted" tabular>
										{index + 1}
									</Text>
								}
								detail={editable(
									`criteria.${index}.check`,
									<InlineMarkdown source={criterion.check} />,
								)}
								{...slots}
							>
								{editable(
									`criteria.${index}.text`,
									<InlineMarkdown source={criterion.text} />,
								)}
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
