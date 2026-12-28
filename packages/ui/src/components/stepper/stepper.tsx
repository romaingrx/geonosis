"use client";

import { t } from "@lingui/core/macro";
import type { ReactNode } from "react";
import { CheckIcon, MinusIcon } from "../../icons";
import { textVariants } from "../../lib/typography";
import { cn } from "../../lib/utils";

/**
 * Horizontal numbered stepper. Three states per step:
 *
 *  - **upcoming** — muted circle with the step number; label is muted.
 *  - **current** — filled primary-color circle with the step number;
 *    label is foreground-bold.
 *  - **complete** — filled muted circle with a checkmark; label is muted.
 *  - **skipped** — like complete but with a `–` instead of a check;
 *    used when the user explicitly skipped an optional step.
 *
 * Connector lines between steps inherit the previous step's "done"
 * coloring so the stepper reads as a left-to-right progress bar.
 *
 * Purely visual — no click affordance. The wizard owns navigation
 * (Back/Next/Cancel/Finish footer buttons).
 */
export type StepStatus = "upcoming" | "current" | "complete" | "skipped";

export interface StepperStep {
	id: string;
	label: ReactNode;
	status: StepStatus;
}

interface StepperProps {
	steps: readonly StepperStep[];
	className?: string;
	"aria-label"?: string;
}

export function Stepper({
	steps,
	className,
	"aria-label": ariaLabel = t`Progress`,
}: StepperProps) {
	return (
		<ol
			aria-label={ariaLabel}
			className={cn("flex items-center gap-2", className)}
		>
			{steps.map((step, index) => {
				const isLast = index === steps.length - 1;
				const isDone = step.status === "complete" || step.status === "skipped";
				return (
					<li
						key={step.id}
						className="flex flex-1 items-center gap-2 last:flex-none"
						aria-current={step.status === "current" ? "step" : undefined}
					>
						<StepIndicator status={step.status} ordinal={index + 1} />
						<span
							className={cn(
								step.status === "current"
									? textVariants({ weight: "semibold" })
									: textVariants({ tone: "muted" }),
								"truncate",
							)}
						>
							{step.label}
						</span>
						{!isLast && (
							<span
								aria-hidden
								className={cn(
									"h-px flex-1",
									isDone ? "bg-foreground/30" : "bg-border",
								)}
							/>
						)}
					</li>
				);
			})}
		</ol>
	);
}

function StepIndicator({
	status,
	ordinal,
}: {
	status: StepStatus;
	ordinal: number;
}) {
	const base = cn(
		textVariants({ size: "caption", weight: "medium", tabular: true }),
		"flex size-6 shrink-0 items-center justify-center rounded-full",
	);
	switch (status) {
		case "current":
			return (
				<span className={cn(base, "bg-foreground text-background")}>
					{ordinal}
				</span>
			);
		case "complete":
			return (
				<span className={cn(base, "bg-foreground/20 text-foreground")}>
					<CheckIcon className="size-3.5" aria-label={t`Step completed`} />
				</span>
			);
		case "skipped":
			return (
				<span className={cn(base, "bg-foreground/15 text-muted-foreground")}>
					<MinusIcon className="size-3.5" aria-label={t`Step skipped`} />
				</span>
			);
		case "upcoming":
			return (
				<span className={cn(base, "bg-muted text-muted-foreground")}>
					{ordinal}
				</span>
			);
	}
}
