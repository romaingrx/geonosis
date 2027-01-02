import { CommandButton } from "@geonosis/ui/commands";
import { EDIT_GOAL, NEW_ISSUE } from "./goal-commands";

/** They show while a `GoalPage` shows the goal to read. */
export const GoalActions = () => (
	<>
		<CommandButton commandId={EDIT_GOAL} size="sm" variant="outline" />
		<CommandButton commandId={NEW_ISSUE} size="sm" />
	</>
);
