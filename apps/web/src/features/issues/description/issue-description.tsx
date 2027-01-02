import { type Description, issueKeys } from "@geonosis/logic/issues";
import { CommandButton } from "@geonosis/ui/commands";
import { useLingui } from "@lingui/react/macro";
import { type Comments, DocumentWords } from "../../comments/embeds";
import { SavedText, useSavedText } from "../../documents/embeds";
import { EDIT_DESCRIPTION } from "../issue-commands";
import { DescriptionVersionLink } from "./description-version-link";

interface IssueDescriptionProps {
	issue: number;
	description: Description;
	comments: Comments;
	isEditing: boolean;
	onEditingChange: (isEditing: boolean) => void;
}

export function IssueDescription({
	issue,
	description,
	comments,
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
			renderWords={(words) => (
				<DocumentWords
					comments={comments}
					source={{
						kind: "document",
						document: description.document,
						version: description.number,
						field: "text",
					}}
					text={words}
					renderVersionLink={(version, name) => (
						<DescriptionVersionLink issue={issue} version={version}>
							{name}
						</DescriptionVersionLink>
					)}
				/>
			)}
			isEditing={isEditing}
			onEdit={() => onEditingChange(true)}
			onDone={() => onEditingChange(false)}
		/>
	);
}
