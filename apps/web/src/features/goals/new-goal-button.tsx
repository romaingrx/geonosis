import { commandId, CommandButton } from "@geonosis/ui/commands";
import { catalog } from "../../commands/catalog";

const NEW_GOAL = commandId(catalog.global, catalog.commands.global.newGoal);

export const NewGoalButton = () => (
	<CommandButton commandId={NEW_GOAL} size="sm" />
);
