import type { ReactNode } from "react";
import { textVariants } from "../../lib/typography";
import { cn } from "../../lib/utils";
import { Text } from "../text";

interface IdentityLabelProps {
	/** The name of the person or the organization. */
	title: ReactNode;
	/** The quiet second line: an email address, a kind. */
	subtitle?: ReactNode;
	className?: string;
}

/** The two-line label beside an avatar or a logo in a menu row. */
export function IdentityLabel({
	title,
	subtitle,
	className,
}: IdentityLabelProps) {
	return (
		<div
			className={cn(
				textVariants({ leading: "tight" }),
				"grid flex-1 text-left",
				className,
			)}
			data-slot="identity-label"
		>
			<Text as="span" size="inherit" weight="medium" className="truncate">
				{title}
			</Text>
			{subtitle ? (
				<Text as="span" size="caption" tone="muted" className="truncate">
					{subtitle}
				</Text>
			) : null}
		</div>
	);
}
