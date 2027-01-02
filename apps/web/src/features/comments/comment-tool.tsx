import {
	CommandButton,
	CommandShortcut,
	commandId,
	scopeCommand,
	useRegisterCommand,
} from "@geonosis/ui/commands";
import { CommentIcon } from "@geonosis/ui/icons";
import { catalog } from "../../commands/catalog";

const { comment } = catalog.commands.global;

const COMMENT = commandId(catalog.global, comment);

/** Comments on the selected words. Its key works while it is on the page. */
export function CommentTool({ onComment }: { onComment: () => void }) {
	useRegisterCommand(
		scopeCommand(catalog.global, comment, {
			icon: CommentIcon,
			run: onComment,
		}),
	);
	return (
		<>
			<CommandButton
				commandId={COMMENT}
				variant="ghost"
				size="sm"
				// A press would end the selection before the click.
				onMouseDown={(event) => event.preventDefault()}
			/>
			<CommandShortcut commandId={COMMENT} className="px-1.5" />
		</>
	);
}
