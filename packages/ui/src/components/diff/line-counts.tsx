import { textVariants } from "../../lib/typography";
import { cn } from "../../lib/utils";
import { formatInt } from "../../value";
import type { DiffFile } from "./types";

export interface LineCountsProps {
	/** One file, or all files of a change. */
	files: ReadonlyArray<Pick<DiffFile, "added" | "removed">>;
}

/** How many lines a change adds and removes. */
export function LineCounts({ files }: LineCountsProps) {
	const added = files.reduce((sum, file) => sum + file.added, 0);
	const removed = files.reduce((sum, file) => sum + file.removed, 0);
	return (
		<span
			className={cn(
				textVariants({ size: "caption", tabular: true }),
				"inline-flex shrink-0 gap-1.5 font-mono empty:hidden",
			)}
		>
			{added > 0 ? (
				<span className="text-(--code-token-inserted)">
					+{formatInt({ value: added })}
				</span>
			) : null}
			{removed > 0 ? (
				<span className="text-(--code-token-deleted)">
					−{formatInt({ value: removed })}
				</span>
			) : null}
		</span>
	);
}
