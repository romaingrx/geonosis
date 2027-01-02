import { type Description, issueKeys } from "@geonosis/logic/issues";
import { useLingui } from "@lingui/react/macro";
import { type Comments, DocumentWords } from "../../comments/embeds";
import { SavedText, useSavedText } from "../../documents/embeds";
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
			renderWords={({ words, version }) => (
				<DocumentWords
					comments={comments}
					source={{
						kind: "document",
						document: description.document,
						version,
						field: "text",
					}}
					text={words}
					renderVersionLink={(number, name) => (
						<DescriptionVersionLink issue={issue} version={number}>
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
