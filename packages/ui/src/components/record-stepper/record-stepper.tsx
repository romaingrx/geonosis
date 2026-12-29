import { t } from "@lingui/core/macro";
import type { ReactNode } from "react";
import { cn } from "../../lib/utils";
import { Text } from "../text";

export interface RecordStepperProps {
	/** The place of the open record in the list, from 1. */
	position: number;
	total: number;
	/** The button that opens the record before the open one. */
	previous: ReactNode;
	/** The button that opens the record after the open one. */
	next: ReactNode;
	className?: string;
}

/** "7 / 245" and two buttons that open the record before or after the
 *  open one, in the order of the list that the reader came from. The app
 *  passes command buttons, so the keys and the tooltips come from the
 *  command registry. */
export function RecordStepper({
	position,
	total,
	previous,
	next,
	className,
}: RecordStepperProps) {
	return (
		<div
			data-slot="record-stepper"
			className={cn("flex shrink-0 items-center gap-1", className)}
		>
			<Text as="span" tone="muted" tabular className="px-1">
				<span className="sr-only">{t`Record ${position} of ${total}`}</span>
				<span aria-hidden="true">
					<span className="text-foreground">{position}</span> / {total}
				</span>
			</Text>
			{previous}
			{next}
		</div>
	);
}
