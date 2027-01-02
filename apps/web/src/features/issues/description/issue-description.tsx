import { type Description, issueKeys } from "@geonosis/logic/issues";
import { CommandButton } from "@geonosis/ui/commands";
import { useLingui } from "@lingui/react/macro";
import { SavedText, useSavedText } from "../../documents/embeds";
import { EDIT_DESCRIPTION } from "../issue-commands";

interface IssueDescriptionProps {
	issue: number;
	description: Description;
	isEditing: boolean;
	onEditingChange: (isEditing: boolean) => void;
}

export function IssueDescription({
	issue,
	description,
	isEditing,
	onEditingChange,
}: IssueDescriptionProps) {
	const { t } = useLingui();
	const state = useSavedText({
		document: description.document,
		newest: description,
		toContent: (text) => ({ kind: "description", content: { text } }),
		shownBy: [issueKeys.change(issue)],
	});
	return (
		<SavedText
			document={description.document}
			newest={description}
			state={state}
			label={t`Description`}
			placeholder={t`Add a description`}
			editButton={
				<CommandButton
					commandId={EDIT_DESCRIPTION}
					size="sm"
					variant="outline"
				/>
			}
			isEditing={isEditing}
			onEdit={() => onEditingChange(true)}
			onDone={() => onEditingChange(false)}
		/>
	);
}
