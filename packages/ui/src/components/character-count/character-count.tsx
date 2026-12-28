import { cn } from "../../lib/utils";
import { Text } from "../text";

interface CharacterCountProps {
	count: number;
	max: number;
	className?: string;
}

/** The length of a text and its limit, as "count / max", beside a text field. */
export function CharacterCount({ count, max, className }: CharacterCountProps) {
	return (
		<Text
			as="span"
			size="caption"
			tone="muted"
			tabular
			className={cn("shrink-0 whitespace-nowrap", className)}
		>
			{count} / {max}
		</Text>
	);
}
