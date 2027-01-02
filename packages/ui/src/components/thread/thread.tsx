import type { ReactNode } from "react";
import type { DateInput } from "../../lib/date";
import { textVariants, writtenTextClass } from "../../lib/typography";
import { cn } from "../../lib/utils";
import { PersonAvatar, personInitials } from "../person";
import { Time } from "../timezone";

interface ThreadProps {
	/** Who resolved it and when. The messages are then quiet. */
	resolved?: ReactNode;
	/** Controls in the corner, such as the one that resolves it. */
	action?: ReactNode;
	/** The messages, from old to new. */
	children: ReactNode;
	/** Under the messages, such as the box for a reply. */
	footer?: ReactNode;
}

/** What people said to each other about one thing. */
export function Thread({ resolved, action, children, footer }: ThreadProps) {
	return (
		<div
			data-slot="thread"
			className="relative flex flex-col gap-3 rounded-lg border bg-card p-3 text-card-foreground in-data-[slot=note]:rounded-none in-data-[slot=note]:border-0 in-data-[slot=note]:bg-transparent in-data-[slot=note]:p-0"
		>
			{action ? (
				<div className="absolute top-2 right-2 flex in-data-[slot=note]:-top-1 in-data-[slot=note]:-right-1">
					{action}
				</div>
			) : null}
			{resolved ? (
				<p
					className={cn(
						textVariants({ size: "caption", tone: "muted", leading: "row" }),
						"pr-8",
					)}
				>
					{resolved}
				</p>
			) : null}
			<ul
				className={cn(
					"flex flex-col gap-3",
					resolved ? "text-muted-foreground" : null,
				)}
			>
				{children}
			</ul>
			{footer}
		</div>
	);
}

interface ThreadMessageProps {
	/** Who wrote it. */
	name: string;
	time: DateInput;
	children: ReactNode;
}

export function ThreadMessage({ name, time, children }: ThreadMessageProps) {
	return (
		<li data-slot="thread-message" className="flex flex-col gap-0.5">
			<div className="flex min-w-0 items-center gap-2 pr-8">
				<PersonAvatar initials={personInitials(name)} />
				<strong className={cn(textVariants({ weight: "medium" }), "truncate")}>
					{name}
				</strong>
				<Time
					date={time}
					format="compact"
					className={cn(
						textVariants({ size: "caption", tone: "muted" }),
						"shrink-0",
					)}
				/>
			</div>
			<div className={cn(writtenTextClass, "pl-7 markdown-small")}>
				{children}
			</div>
		</li>
	);
}
