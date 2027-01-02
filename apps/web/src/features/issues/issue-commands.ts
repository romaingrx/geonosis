import {
	commandId,
	commandSpec,
	useRegisterCommands,
} from "@geonosis/ui/commands";
import { EditIcon } from "@geonosis/ui/icons";
import { catalog } from "../../commands/catalog";
import { useDetailCommands } from "../../commands/use-detail-commands";

const SCOPE = catalog.scope("issues.detail", {
	namespace: "issues.detail",
	context: "issueDetail",
});

const { editDescription } = catalog.commands.issueDetail;

export const EDIT_DESCRIPTION = commandId(SCOPE, editDescription);

interface IssueCommands {
	/** Whether the description is loaded. */
	canEdit: boolean;
	isEditing: boolean;
	onEditingChange: (isEditing: boolean) => void;
	/** Where `back` leads while nobody edits. */
	onBack: () => void;
}

export function useIssueCommands({
	canEdit,
	isEditing,
	onEditingChange,
	onBack,
}: IssueCommands): void {
	useDetailCommands(SCOPE, {
		back: () => (isEditing ? onEditingChange(false) : onBack()),
	});
	useRegisterCommands(SCOPE, [
		commandSpec(SCOPE, editDescription, {
			icon: EditIcon,
			enabled: canEdit && !isEditing,
			run: () => onEditingChange(true),
		}),
	]);
}
