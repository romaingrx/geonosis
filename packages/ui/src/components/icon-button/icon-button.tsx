import type { ComponentProps, ReactElement, ReactNode } from "react";
import { Button, type ButtonVariants } from "../../ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "../../ui/tooltip";

/** The icon: the children, or the content of the element that replaces the
 *  button, such as a link. */
type IconContent =
	| { children: ReactNode; render?: never }
	| { children?: never; render: ReactElement };

type IconButtonProps = Omit<
	ComponentProps<typeof Button>,
	"aria-label" | "children" | "render" | "size"
> &
	IconContent & {
		/** The name of the button. The tooltip shows it. */
		label: string;
		"aria-label"?: never;
		/** The text of the tooltip, where it differs from the name. */
		tooltip?: string;
		tooltipSide?: ComponentProps<typeof TooltipContent>["side"];
		size?: Extract<ButtonVariants["size"], `icon${string}`>;
	};

/** A button that shows only an icon, with its name in a tooltip. */
export function IconButton({
	label,
	tooltip = label,
	tooltipSide,
	variant = "ghost",
	size = "icon-sm",
	children,
	...props
}: IconButtonProps) {
	return (
		<Tooltip>
			<TooltipTrigger
				render={
					<Button variant={variant} size={size} {...props} aria-label={label}>
						{/* The spinner takes the place of the icon. */}
						{props.loading ? null : children}
					</Button>
				}
			/>
			<TooltipContent side={tooltipSide}>{tooltip}</TooltipContent>
		</Tooltip>
	);
}
