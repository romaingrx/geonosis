import type { ReactNode } from "react";
import { textVariants } from "../../lib/typography";
import { Disclosure } from "./disclosure";

interface StepProps {
	/** What happened, in one line. A long {@link StepObject} truncates. */
	line: ReactNode;
	/** A word at the end of the line, where the step did not end well. */
	problem?: ReactNode;
	/** What the step got and gave. */
	children: ReactNode;
}

/** One step of the work, which opens on its details. */
export function Step({ line, problem, children }: StepProps) {
	return (
		<li className="min-w-0">
			<Disclosure
				slot="conversation-step"
				wide={problem !== undefined}
				line={
					<>
						<span className="flex min-w-0 items-baseline gap-1.5">{line}</span>
						{problem === undefined ? null : (
							<>
								{" "}
								<span className="ml-auto shrink-0 text-destructive">
									{problem}
								</span>
							</>
						)}
					</>
				}
			>
				<div className="flex min-w-0 flex-col gap-2 pt-1 pb-2">{children}</div>
			</Disclosure>
		</li>
	);
}

/** What a step was about, such as a file or a command. */
export const StepObject = ({ children }: { children: string }) => (
	<code title={children} className="min-w-0 truncate font-mono text-foreground">
		{children}
	</code>
);

/** Words between two steps. */
export const StepWords = ({ children }: { children: ReactNode }) => (
	<li
		className={textVariants({
			tone: "muted",
			leading: "prose",
			className: "min-w-0 py-0.5 wrap-break-word",
		})}
	>
		{children}
	</li>
);
