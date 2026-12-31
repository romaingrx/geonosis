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

interface FactRowProps {
	/** A 16 px mark of its state. */
	mark: ReactNode;
	/** A quiet line under the text. */
	detail?: ReactNode;
	/** At the end of the row, and under the text on a phone. */
	meta?: ReactNode;
	children: ReactNode;
}

export function FactRow({ mark, detail, meta, children }: FactRowProps) {
	return (
		<li className={cn(textVariants({ leading: "row" }), "flex gap-2.5")}>
			<span className="flex h-5 w-4 shrink-0 items-center justify-center">
				{mark}
			</span>
			<div className="flex min-w-0 flex-1 flex-col sm:flex-row sm:gap-4">
				<div className="min-w-0 flex-1 wrap-break-word whitespace-pre-line">
					{children}
					{detail ? (
						<div className="text-muted-foreground">{detail}</div>
					) : null}
				</div>
				{meta ? (
					<span
						className={cn(
							textVariants({ size: "caption", tone: "muted", leading: "row" }),
							"shrink-0",
						)}
					>
						{meta}
					</span>
				) : null}
			</div>
		</li>
	);
}
