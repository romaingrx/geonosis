"use client";

import type { ComponentProps } from "react";
import { SidebarMenuButton, useSidebar } from "../components/sidebar";
import { cn } from "../lib/utils";
import { type Scope, scopeCommand } from "./catalog";
import { chromeCommandId, GEONOSIS_COMMANDS } from "./chrome-commands";
import { CommandButton, CommandShortcut } from "./components";
import { useOptionalCommand, useRegisterCommand } from "./hooks";
import type { CommandId, GlobalContext } from "./types";

/** Command id owned by `<ToggleSidebarCommand>`. */
export const TOGGLE_SIDEBAR_COMMAND_ID: CommandId =
	chromeCommandId("toggleSidebar");

export interface ToggleSidebarCommandProps {
	/** The global scope, where the command registers. */
	scope: Scope<GlobalContext>;
}

/**
 * Registers Cmd/Ctrl+B → toggle sidebar as a ``CommandSpec``. Mount
 * once inside ``<SidebarProvider>`` so the shortcut flows through the
 * registry (participating in the shortcuts sheet + collision audit)
 * instead of competing with the command layer via a raw
 * ``window.addEventListener``.
 */
export function ToggleSidebarCommand({ scope }: ToggleSidebarCommandProps) {
	const { toggleSidebar } = useSidebar();
	useRegisterCommand(
		scopeCommand(scope, GEONOSIS_COMMANDS.toggleSidebar, {
			run: () => toggleSidebar(),
		}),
	);
	return null;
}

/**
 * Sidebar row that runs a registered command; tooltip, chip and click all
 * derive from `commandId`. A navigation row that only shows a hotkey passes
 * `shortcut={<CommandShortcut … />}` to `<SidebarMenuButton>` instead.
 */
export function SidebarMenuCommandButton({
	commandId,
	tooltip,
	className,
	...props
}: Omit<
	ComponentProps<typeof SidebarMenuButton>,
	"render" | "shortcut" | "tooltip" | "children"
> & {
	commandId: CommandId;
	/** Override the tooltip label. Defaults to the command's registered `label`. */
	tooltip?: string;
}) {
	const command = useOptionalCommand(commandId);
	return (
		<CommandButton
			commandId={commandId}
			render={
				<SidebarMenuButton
					tooltip={tooltip ?? command?.label}
					shortcut={<CommandShortcut commandId={commandId} />}
					className={cn("text-muted-foreground", className)}
					{...props}
				/>
			}
		/>
	);
}
