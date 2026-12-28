import type { ReactNode } from "react";
import type { IconLike } from "../../icons/types";
import { Tooltip, TooltipContent, TooltipTrigger } from "../../ui/tooltip";
import { ValueLabel } from "../../value/value-label";

interface MetaItemProps {
	icon: IconLike;
	/** The field name. The tooltip and screen readers show it. */
	label: string;
	children: ReactNode;
}

/** One fact of a {@link MetaRow} as an icon and a value. The label shows
 *  in a tooltip. */
export function MetaItem({ icon, label, children }: MetaItemProps) {
	return (
		<Tooltip>
			<TooltipTrigger render={<span className="flex min-w-0" />}>
				<ValueLabel icon={icon} className="min-w-0">
					<span className="sr-only">{label}</span>
					{children}
				</ValueLabel>
			</TooltipTrigger>
			<TooltipContent>{label}</TooltipContent>
		</Tooltip>
	);
}
