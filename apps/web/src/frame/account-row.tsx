import type { Session } from "@geonosis/logic/session";
import { commandId, CommandMenuItem } from "@geonosis/ui/commands";
import {
	ActionMenu,
	ActionMenuContent,
	ActionMenuTrigger,
} from "@geonosis/ui/components/action-menu";
import { PersonAvatar, personInitials } from "@geonosis/ui/components/person";
import {
	SidebarMenuButton,
	SidebarMenuItem,
} from "@geonosis/ui/components/sidebar";
import { ChevronUpDownIcon } from "@geonosis/ui/icons";
import { catalog } from "../commands/catalog";

/** Who is signed in, and the way out. */
export function AccountRow({ session: { login } }: { session: Session }) {
	return (
		<SidebarMenuItem>
			<ActionMenu>
				<ActionMenuTrigger
					render={
						<SidebarMenuButton tooltip={login}>
							<PersonAvatar
								initials={personInitials(login)}
								className="-ml-0.5"
							/>
							<span className="min-w-0 truncate">{login}</span>
							<ChevronUpDownIcon className="ml-auto text-muted-foreground" />
						</SidebarMenuButton>
					}
				/>
				<ActionMenuContent title={login} side="top" align="start">
					<CommandMenuItem
						commandId={commandId(
							catalog.global,
							catalog.commands.global.signOut,
						)}
					/>
				</ActionMenuContent>
			</ActionMenu>
		</SidebarMenuItem>
	);
}
