import {
	commandId,
	commandSpec,
	useRegisterCommands,
} from "@geonosis/ui/commands";
import { EditIcon } from "@geonosis/ui/icons";
import { useNavigate } from "@tanstack/react-router";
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
}

export function useIssueCommands({
	canEdit,
	isEditing,
	onEditingChange,
}: IssueCommands): void {
	const navigate = useNavigate();
	useDetailCommands(SCOPE, {
		back: () =>
			isEditing ? onEditingChange(false) : void navigate({ to: "/issues" }),
	});
	useRegisterCommands(SCOPE, [
		commandSpec(SCOPE, editDescription, {
			icon: EditIcon,
			enabled: canEdit && !isEditing,
			run: () => onEditingChange(true),
		}),
	]);
}
