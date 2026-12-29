import type { ReactElement } from "react";
import { Tooltip, TooltipContent, TooltipTrigger } from "../../ui/tooltip";

/**
 * Wraps a toolbar trigger in its tooltip. The app passes a wrapper that
 * shows the shortcut of the command behind the trigger, because
 * `data-table` must not import the command registry.
 */
export type TriggerTooltip = (trigger: ReactElement) => ReactElement;

export function labelTooltip(label: string): TriggerTooltip {
	return (trigger) => (
		<Tooltip>
			<TooltipTrigger render={trigger} />
			<TooltipContent>{label}</TooltipContent>
		</Tooltip>
	);
}
