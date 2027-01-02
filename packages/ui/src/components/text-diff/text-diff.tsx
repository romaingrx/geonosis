import { diffWordsWithSpace } from "diff";
import { useId } from "react";
import { cn } from "../../lib/utils";
import { Deleted, Inserted } from "../changes";

/** Past this, a comparison word by word takes the browser too long. */
const TIMEOUT_MS = 500;

interface TextDiffProps {
	before: string;
	after: string;
	className?: string;
}

/** The words that were added and removed. It shows the source of a Markdown
 *  text, so a change of its marks is visible too. */
export function TextDiff({ before, after, className }: TextDiffProps) {
	const id = useId();
	const parts = diffWordsWithSpace(before, after, { timeout: TIMEOUT_MS }) ?? [
		{ value: before, removed: true, added: false },
		{ value: after, removed: false, added: true },
	];
	return (
		<div
			data-slot="text-diff"
			className={cn("min-w-0 wrap-break-word whitespace-pre-wrap", className)}
		>
			{parts.map(({ value, added, removed }, index) => {
				// Words that take the place of others follow them.
				const first = added && parts[index - 1]?.removed ? index - 1 : index;
				const change = `${id}${first}`;
				if (added)
					return (
						// oxlint-disable-next-line react/no-array-index-key -- a part has no state and no other name.
						<Inserted key={index} change={change}>
							{value}
						</Inserted>
					);
				if (removed)
					return (
						// oxlint-disable-next-line react/no-array-index-key -- a part has no state and no other name.
						<Deleted key={index} change={change}>
							{value}
						</Deleted>
					);
				return value;
			})}
		</div>
	);
}
