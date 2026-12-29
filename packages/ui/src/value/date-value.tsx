import type { ComponentProps } from "react";
import { formatIsoDateLabel } from "../lib/date";
import { NoValue } from "./no-value";

export interface DateValueProps extends Omit<
	ComponentProps<"time">,
	"children" | "dateTime"
> {
	/** Calendar day as `YYYY-MM-DD`; it has no time zone. */
	value: string | null | undefined;
}

/** Render a calendar day. `<Time>` is for instants and would shift the day by zone. */
export function DateValue({ value, className, ...props }: DateValueProps) {
	if (!value) return <NoValue className={className} {...props} />;
	return (
		<time
			data-slot="date-value"
			dateTime={value}
			className={className}
			{...props}
		>
			{formatIsoDateLabel(value)}
		</time>
	);
}
