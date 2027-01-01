import { t } from "@lingui/core/macro";
import type { ReactNode } from "react";
import { ExternalIcon } from "../../icons";
import { inlineLinkClass } from "../../lib/typography";
import { cn } from "../../lib/utils";

export interface ExternalLinkProps {
	href: string;
	children: ReactNode;
}

/** A link inside text to another site, which opens in a new tab. */
export function ExternalLink({ href, children }: ExternalLinkProps) {
	return (
		<a
			href={href}
			target="_blank"
			rel="noopener noreferrer"
			className={cn(
				inlineLinkClass,
				"touch-hit-area relative inline-flex shrink-0 items-center gap-0.5 underline",
			)}
		>
			{children}
			<ExternalIcon aria-hidden className="size-3.5" />
			<span className="sr-only">{t`(opens a new tab)`}</span>
		</a>
	);
}
