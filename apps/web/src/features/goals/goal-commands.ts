import {
	commandId,
	commandSpec,
	useRegisterCommands,
} from "@geonosis/ui/commands";
import { CreateIcon, EditIcon } from "@geonosis/ui/icons";
import { catalog } from "../../commands/catalog";
import { useDetailCommands } from "../../commands/use-detail-commands";

const SCOPE = catalog.scope("goals.detail", {
	namespace: "goals.detail",
	context: "goalDetail",
});

const { edit, newIssue } = catalog.commands.goalDetail;

export const EDIT_GOAL = commandId(SCOPE, edit);
export const NEW_ISSUE = commandId(SCOPE, newIssue);

interface GoalCommands {
	onEdit: () => void;
	onNewIssue: () => void;
	onBack: () => void;
}

export function useGoalCommands({
	onEdit,
	onNewIssue,
	onBack,
}: GoalCommands): void {
	useDetailCommands(SCOPE, { back: onBack });
	useRegisterCommands(SCOPE, [
		commandSpec(SCOPE, edit, { icon: EditIcon, run: onEdit }),
		commandSpec(SCOPE, newIssue, { icon: CreateIcon, run: onNewIssue }),
	]);
}
