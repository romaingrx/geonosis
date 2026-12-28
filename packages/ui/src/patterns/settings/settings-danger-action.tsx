import type { ComponentProps } from "react";
import { cn } from "../../lib/utils";
import { Button } from "../../ui/button";

/**
 * Quiet destructive action for a danger-zone row (inside a
 * {@link SettingsSection} with `variant="destructive"`) — an outlined,
 * destructive-tinted button rather than a solid red block, so the section
 * stays calm until the user commits in the confirm dialog. Suffix the
 * label with `…` when it opens a confirm (e.g. "Delete run…").
 */
export function SettingsDangerAction({
	className,
	...props
}: ComponentProps<typeof Button>) {
	return (
		<Button
			variant="outline"
			size="sm"
			data-slot="settings-danger-action"
			className={cn(
				"border-destructive/30 text-destructive hover:border-destructive/50 hover:bg-destructive/10 hover:text-destructive",
				className,
			)}
			{...props}
		/>
	);
}
