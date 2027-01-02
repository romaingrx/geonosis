import {
	type Goal,
	type GoalText,
	type GoalTextFields,
	goalBase,
	goalKeys,
	goalTextFields,
	goalTextSchema,
	needsNewYes,
} from "@geonosis/logic/goals";
import { Text } from "@geonosis/ui/components/text";
import { Form, useZodForm, WatchedFields } from "@geonosis/ui/forms";
import { Trans, useLingui } from "@lingui/react/macro";
import { RecordMeta } from "../../components/record-meta";
import { DocumentEditor, useNewVersion } from "../documents/embeds";
import { GoalComparison } from "./goal-comparison";
import { GoalFields, type GoalTextField } from "./goal-fields";

interface GoalEditorProps {
	goal: Goal;
	restored: GoalText | undefined;
	focus: GoalTextField;
	/** The page keeps them, and loses them when the person leaves it. */
	hasUnsentComments: boolean;
	onClose: () => void;
}

/** Saves the goal as a whole, because one yes covers all of it. */
export function GoalEditor({
	goal,
	restored,
	focus,
	hasUnsentComments,
	onClose,
}: GoalEditorProps) {
	const { t } = useLingui();
	const { read, save, state } = useNewVersion({
		document: goal.document,
		newest: { number: goal.edit, content: goal },
		shownBy: [goalKeys.detail(goal.number)],
	});
	const schema = goalTextSchema(goalBase(read));
	const form = useZodForm(schema, goalTextFields(restored ?? goal.text));
	const isRestored = restored !== undefined;
	const needsYes = (fields: unknown) => {
		const { data: text } = schema.safeParse(fields);
		return text !== undefined && needsNewYes(read, text);
	};
	return (
		<Form {...form} isDirty={isRestored || hasUnsentComments}>
			<DocumentEditor
				document={goal.document}
				newest={goal.edit}
				state={state}
				title={t`Edit goal ${goal.number}`}
				saveLabel={t`Save goal`}
				properties={<RecordMeta record={goal} />}
				comparison={<GoalComparison before={read.text} after={goal.text} />}
				notice={
					<WatchedFields<GoalTextFields>
						render={(fields) =>
							needsYes(fields) ? (
								<Text as="span" size="caption" tone="muted">
									<Trans>This change needs a yes from {goal.owner}.</Trans>
								</Text>
							) : null
						}
					/>
				}
				isDirty={isRestored || form.formState.isDirty}
				onSubmit={(event) =>
					void form.handleSubmit((content) =>
						save({ kind: "goal", content }, onClose),
					)(event)
				}
				onClose={onClose}
			>
				<GoalFields focus={focus} />
			</DocumentEditor>
		</Form>
	);
}
