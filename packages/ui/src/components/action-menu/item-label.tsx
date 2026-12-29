import type { ReactNode } from "react";
import { Text } from "../text";

/** The text of a menu row: the label on one line, and an optional
 *  description under it that wraps. */
export function ItemLabel({
	description,
	children,
}: {
	description: ReactNode | undefined;
	children: ReactNode;
}) {
	if (description === undefined) {
		return <span className="flex-1 truncate">{children}</span>;
	}
	return (
		<span className="flex min-w-0 flex-1 flex-col">
			<span className="truncate">{children}</span>
			<Text as="span" size="caption" tone="muted">
				{description}
			</Text>
		</span>
	);
}
