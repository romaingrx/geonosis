import { t } from "@lingui/core/macro";
import type { MouseEvent } from "react";
import { textVariants } from "../../lib/typography";
import { cn } from "../../lib/utils";

export interface SkipLinkProps {
	/** The id of the main content element. It needs `tabIndex={-1}`. */
	targetId: string;
}

/**
 * The first focusable element of a page shell. It stays hidden until it gets
 * focus, then moves the focus past the navigation to the main content.
 */
export function SkipLink({ targetId }: SkipLinkProps) {
	// A hash change is a router navigation, so the link moves the focus
	// itself and leaves the URL as it is.
	const skip = (event: MouseEvent<HTMLAnchorElement>) => {
		event.preventDefault();
		const target = document.getElementById(targetId);
		if (!target) throw new Error(`SkipLink: no element has id "${targetId}"`);
		target.focus();
	};
	return (
		<a
			href={`#${targetId}`}
			onClick={skip}
			className={cn(
				textVariants({ weight: "medium" }),
				"sr-only rounded-md bg-background shadow-md outline-none focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:px-3 focus:py-2 focus:ring-[3px] focus:ring-ring/50",
			)}
		>
			{t`Skip to content`}
		</a>
	);
}
