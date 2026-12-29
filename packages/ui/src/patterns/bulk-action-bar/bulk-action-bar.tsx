import { plural, t } from "@lingui/core/macro";
import type { ReactNode } from "react";
import { Text } from "../../components/text";

interface BulkActionBarProps {
	/** The number of selected items. The bar shows only for one or more. */
	count: number;
	/** The controls of the selection, such as "Actions" and "Clear". */
	children: ReactNode;
}

/**
 * The floating bar at the bottom of a list with a selection:
 * the count, then the controls that act on the selected items, as in
 * Linear.
 */
export function BulkActionBar({ count, children }: BulkActionBarProps) {
	if (count === 0) return null;
	return (
		<div
			role="toolbar"
			aria-label={t`Selection`}
			data-slot="bulk-action-bar"
			className="fixed inset-x-0 bottom-6 z-40 mx-auto flex w-fit items-center gap-1 rounded-lg border bg-popover py-1 pr-1 pl-3 text-popover-foreground shadow-float"
		>
			<Text as="span" className="pr-2 tabular-nums">
				{plural(count, { one: "# selected", other: "# selected" })}
			</Text>
			{children}
		</div>
	);
}
