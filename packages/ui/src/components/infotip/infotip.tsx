import type { Popover as PopoverPrimitive } from "@base-ui/react/popover";
import type { ReactNode } from "react";
import { textVariants } from "../../lib/typography";
import { cn } from "../../lib/utils";
import {
	Popover,
	PopoverContent,
	PopoverDescription,
	PopoverTrigger,
} from "../../ui/popover";

export interface InfotipProps extends Omit<
	PopoverPrimitive.Trigger.Props,
	"openOnHover" | "delay" | "closeDelay" | "className" | "content"
> {
	/** The information that the popup shows. */
	content: ReactNode;
	className?: string;
}

/**
 * A trigger that shows `content` in a popover on hover, click, or tap.
 * Use it for information that the screen shows nowhere else: Base UI
 * turns tooltips off on touch, and a tooltip gives a screen reader
 * nothing. The popup copies the look of `TooltipContent`.
 */
export function Infotip({ content, className, ...props }: InfotipProps) {
	return (
		<Popover>
			<PopoverTrigger
				openOnHover
				delay={0}
				className={cn(
					"inline-flex cursor-default rounded-sm outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50",
					className,
				)}
				{...props}
			/>
			<PopoverContent
				side="top"
				className={cn(
					textVariants({ size: "caption" }),
					"w-fit max-w-64 px-2.5 py-1.5 text-balance",
				)}
			>
				<PopoverDescription className="text-popover-foreground">
					{content}
				</PopoverDescription>
			</PopoverContent>
		</Popover>
	);
}
