import type { ComponentProps } from "react";
import { cn } from "../../lib/utils";
import { badgeVariants } from "../../ui/badge";
import { STAGE, type StatusStage } from "./status-stages";

interface StatusChipProps extends ComponentProps<"span"> {
	stage: StatusStage;
}

export function StatusChip({ stage, className, ...props }: StatusChipProps) {
	return (
		<span
			data-slot="status-chip"
			data-stage={stage}
			className={cn(
				badgeVariants({ variant: null }),
				STAGE[stage].tint,
				STAGE[stage].text,
				className,
			)}
			{...props}
		/>
	);
}
