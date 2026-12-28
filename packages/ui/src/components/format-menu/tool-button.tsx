import type { ComponentType } from "react";
import { cn } from "../../lib/utils";
import { Separator } from "../../ui/separator";
import { IconButton } from "../icon-button";

export interface ToolButtonProps {
	label: string;
	icon: ComponentType<{ className?: string }>;
	/** Whether the format is on. Leave it out for a button that is no toggle. */
	active?: boolean;
	disabled?: boolean;
	onClick: () => void;
}

/**
 * A button of a format toolbar. It prevents the default of `mousedown`, so
 * the editor keeps the focus and the selection: a blur would run the save
 * of a field before the command. It acts on `click`, so a key press acts too.
 */
export function ToolButton({
	label,
	icon: Icon,
	active,
	disabled,
	onClick,
}: ToolButtonProps) {
	return (
		<IconButton
			label={label}
			aria-pressed={active}
			disabled={disabled}
			onMouseDown={(event) => event.preventDefault()}
			onClick={onClick}
			className={cn(active && "bg-accent text-accent-foreground")}
		>
			<Icon />
		</IconButton>
	);
}

/** The divider between two groups of a format toolbar. */
export function ToolbarDivider() {
	return (
		<Separator
			orientation="vertical"
			className="mx-0.5 data-[orientation=vertical]:h-5"
		/>
	);
}
