import { textVariants } from "../../lib/typography";
import { cn } from "../../lib/utils";
import { IntValue } from "../../value/int-value";

export interface HeadingCountProps {
	value: number;
	className?: string;
}

/** The count after the title of a heading: "Parties 3". The space keeps
 *  the title and the count apart in the accessible name, also where a flex
 *  gap sets the visual space. */
export function HeadingCount({ value, className }: HeadingCountProps) {
	return (
		<>
			{" "}
			<IntValue
				value={value}
				data-slot="heading-count"
				className={cn(
					textVariants({ size: "inherit", tone: "muted", weight: "normal" }),
					className,
				)}
			/>
		</>
	);
}
