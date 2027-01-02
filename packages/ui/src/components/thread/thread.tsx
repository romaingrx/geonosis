import type { ReactNode } from "react";
import type { DateInput } from "../../lib/date";
import { textVariants } from "../../lib/typography";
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
			className="relative flex flex-col gap-3 rounded-lg border bg-card p-3 text-card-foreground"
		>
			{action ? (
				<div className="absolute top-2 right-2 flex">{action}</div>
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
		<li data-slot="thread-message" className="flex flex-col gap-1">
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
			<div
				className={cn(
					textVariants({ leading: "prose" }),
					"min-w-0 pl-7 text-pretty wrap-break-word **:first:mt-0 **:last:mb-0",
				)}
			>
				{children}
			</div>
		</li>
	);
}
