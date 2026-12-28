import type { ReactNode } from "react";
import { StatusDot } from "../../components/status";
import { Text } from "../../components/text";
import { type StatusTone, toneTextClass } from "../../lib/tone";
import { cn } from "../../lib/utils";

interface KeyFactsProps {
	/** Three to five `KeyFact`s. */
	children: ReactNode;
}

/**
 * The key facts of a record, in one row between its header and its tabs.
 * A narrow body puts them in two columns. A value wraps, so a short row
 * of facts never cuts the words that tell the state.
 */
export function KeyFacts({ children }: KeyFactsProps) {
	return (
		<dl
			data-slot="key-facts"
			className="grid min-w-0 grid-cols-2 gap-x-5 gap-y-4 detail-wide:auto-cols-auto detail-wide:grid-flow-col detail-wide:grid-cols-none"
		>
			{children}
		</dl>
	);
}

interface KeyFactBase {
	label: ReactNode;
	value: ReactNode;
	/** Shows the value at the size of a key figure. One fact of a row at
	 *  most: a second figure takes attention from the first. */
	figure?: boolean;
}

type KeyFactProps = KeyFactBase &
	(
		| { hint?: never; tone?: never }
		| {
				/** One line under the value, such as a reference or a due date. */
				hint: ReactNode;
				/** Colours the hint and puts a status dot before it. */
				tone?: StatusTone;
		  }
	);

export function KeyFact({
	label,
	value,
	hint,
	tone,
	figure = false,
}: KeyFactProps) {
	return (
		<div
			data-slot="key-fact"
			className="flex min-w-0 flex-col gap-1 detail-wide:border-l detail-wide:pl-5 detail-wide:first:border-l-0 detail-wide:first:pl-0"
		>
			<Text as="dt" size="caption" tone="muted" className="truncate">
				{label}
			</Text>
			<Text
				as="dd"
				size={figure ? "display" : "title"}
				weight={figure ? "semibold" : "medium"}
				tabular={figure}
				className="wrap-break-word"
			>
				{value}
			</Text>
			{hint ? (
				<Text
					as="dd"
					size="caption"
					tone={tone ? undefined : "muted"}
					className={cn("truncate", tone && toneTextClass(tone))}
				>
					{tone ? (
						<StatusDot tone={tone} decorative className="me-1.5" />
					) : null}
					{hint}
				</Text>
			) : null}
		</div>
	);
}
