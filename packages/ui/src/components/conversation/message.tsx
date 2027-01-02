import type { ReactNode } from "react";
import { textVariants } from "../../lib/typography";
import { cn } from "../../lib/utils";
import { StatusDot } from "../status";

interface MessageProps {
	/** The avatar of the author. */
	mark?: ReactNode;
	/** Who wrote it. */
	author: ReactNode;
	/** When it was sent or read. */
	meta?: ReactNode;
	children: ReactNode;
}

/** What a person wrote: a card on the right. */
export function Message({ mark, author, meta, children }: MessageProps) {
	return (
		<article
			data-slot="conversation-message"
			className="flex max-w-[85%] min-w-0 flex-col gap-1 self-end rounded-lg bg-muted px-3 py-2"
		>
			<header
				className={cn(
					textVariants({ size: "caption" }),
					"flex min-w-0 items-center gap-2",
					// The color of a plain avatar is the one of this card.
					"**:data-[slot=avatar-fallback]:bg-primary-fill **:data-[slot=avatar-fallback]:text-primary-fill-foreground",
				)}
			>
				{mark}
				<span className={textVariants({ weight: "medium" })}>{author}</span>
				{meta === undefined ? null : (
					<span className={textVariants({ tone: "muted" })}>{meta}</span>
				)}
			</header>
			<div
				className={cn(
					textVariants({ leading: "prose" }),
					"min-w-0 wrap-break-word whitespace-pre-wrap",
				)}
			>
				{children}
			</div>
		</article>
	);
}

/** What the agent says at the end of its work. */
export const Answer = ({ children }: { children: ReactNode }) => (
	<div data-slot="conversation-answer" className="min-w-0">
		{children}
	</div>
);

/** What happens right now. */
export const Now = ({ children }: { children: ReactNode }) => (
	<p
		data-slot="conversation-now"
		className={cn(
			textVariants({ tone: "muted", leading: "row" }),
			"flex min-w-0 items-baseline gap-1.5",
		)}
	>
		<StatusDot tone="accent" pulse decorative className="self-center" />
		{children}
	</p>
);
