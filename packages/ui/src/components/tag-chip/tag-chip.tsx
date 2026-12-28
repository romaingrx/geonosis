import type { ComponentProps } from "react";
import { type TagTone, toneSurfaceClass } from "../../lib/tone";
import { cn } from "../../lib/utils";
import { badgeVariants } from "../../ui/badge";

interface TagChipProps extends ComponentProps<"span"> {
	tone: TagTone;
}

export function TagChip({ tone, className, ...props }: TagChipProps) {
	return (
		<span
			data-slot="tag-chip"
			data-tone={tone}
			className={cn(
				badgeVariants({ variant: null }),
				toneSurfaceClass(tone),
				className,
			)}
			{...props}
		/>
	);
}
