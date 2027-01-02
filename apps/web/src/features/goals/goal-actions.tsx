import { CommandButton } from "@geonosis/ui/commands";
import { useIsMobile } from "@geonosis/ui/hooks/use-mobile";
import { EDIT_GOAL, NEW_ISSUE } from "./goal-commands";

/** They show while a `GoalPage` shows the goal to read. */
export function GoalActions() {
	const isMobile = useIsMobile();
	return (
		<>
			<CommandButton
				commandId={EDIT_GOAL}
				size="sm"
				variant="outline"
				iconOnly={isMobile}
			/>
			<CommandButton commandId={NEW_ISSUE} size="sm" />
		</>
	);
}
