import { cn } from "../../lib/utils";

interface SegmentsProps {
	total: number;
	done: number;
}

/** A small bar with one part for each thing to do. A text beside it says the
 *  numbers, so assistive technology skips it. */
export function Segments({ total, done }: SegmentsProps) {
	return (
		<span aria-hidden="true" className="flex w-16 gap-0.5">
			{Array.from({ length: total }, (_, index) => (
				<span
					// oxlint-disable-next-line react/no-array-index-key -- the parts are all the same.
					key={index}
					className={cn(
						"h-1 min-w-0 flex-1 rounded-full",
						index < done ? "bg-positive" : "bg-track",
					)}
				/>
			))}
		</span>
	);
}
