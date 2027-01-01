import { textVariants } from "@geonosis/ui/lib/typography";
import { cn } from "@geonosis/ui/lib/utils";
import type { ReactNode } from "react";

/** Short facts of one kind, such as what must be true. */
export function FactList({
	label,
	children,
}: {
	/** Names the list for a screen reader. */
	label: string;
	children: ReactNode;
}) {
	return (
		<ul aria-label={label} className="flex flex-col gap-3">
			{children}
		</ul>
	);
}

/** What others add to a row. */
export interface FactRowSlots {
	/** A control at the end, which shows on hover, on focus and on a touch screen. */
	action?: ReactNode;
	/** Under the text. */
	below?: ReactNode;
}

interface FactRowProps extends FactRowSlots {
	/** A 16 px mark of its state. */
	mark: ReactNode;
	/** A quiet line under the text. */
	detail?: ReactNode;
	/** At the end of the row, and under the text on a phone. */
	meta?: ReactNode;
	children: ReactNode;
}

export function FactRow({
	mark,
	detail,
	meta,
	action,
	below,
	children,
}: FactRowProps) {
	return (
		<li
			className={cn(
				textVariants({ leading: "row" }),
				"group/fact flex gap-2.5",
			)}
		>
			<span className="flex h-5 w-4 shrink-0 items-center justify-center">
				{mark}
			</span>
			<div className="flex min-w-0 flex-1 flex-col">
				<div className="flex items-start gap-2">
					<div className="flex min-w-0 flex-1 flex-col sm:flex-row sm:gap-4">
						<div className="min-w-0 flex-1 wrap-break-word whitespace-pre-wrap">
							{children}
							{detail ? (
								<div className="text-muted-foreground">{detail}</div>
							) : null}
						</div>
						{meta ? (
							<span
								className={cn(
									textVariants({
										size: "caption",
										tone: "muted",
										leading: "row",
									}),
									"shrink-0",
								)}
							>
								{meta}
							</span>
						) : null}
					</div>
					{action ? <RowAction>{action}</RowAction> : null}
				</div>
				{below}
			</div>
		</li>
	);
}

/** Quiet until the row has the pointer or the focus. */
export function RowAction({ children }: { children: ReactNode }) {
	return (
		<span className="-my-1 flex shrink-0 opacity-0 transition-opacity group-focus-within/fact:opacity-100 group-hover/fact:opacity-100 pointer-coarse:opacity-100">
			{children}
		</span>
	);
}
