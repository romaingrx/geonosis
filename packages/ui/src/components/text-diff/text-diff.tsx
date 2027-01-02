import { diffWordsWithSpace } from "diff";
import { cn } from "../../lib/utils";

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
				// oxlint-disable-next-line react/no-array-index-key -- a part has no state and no other name.
				if (added) return <Added key={index} text={value} />;
				// oxlint-disable-next-line react/no-array-index-key -- a part has no state and no other name.
				if (removed) return <Removed key={index} text={value} />;
				return value;
			})}
		</div>
	);
}

const Added = ({ text }: { text: string }) => (
	<ins className="text-primary underline decoration-primary/50 underline-offset-2 [del+&]:ml-1">
		{text}
	</ins>
);

const Removed = ({ text }: { text: string }) => (
	<del className="text-muted-foreground line-through">{text}</del>
);
