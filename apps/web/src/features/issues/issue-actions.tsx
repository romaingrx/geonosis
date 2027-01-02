import { CommandButton } from "@geonosis/ui/commands";
import { EDIT_DESCRIPTION } from "./issue-commands";

/** They show while an `IssuePage` shows the issue to read. */
export const IssueActions = () => (
	<CommandButton commandId={EDIT_DESCRIPTION} size="sm" variant="outline" />
);
