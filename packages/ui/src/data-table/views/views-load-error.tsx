import { i18n } from "@geonosis/i18n";
import { msg, t } from "@lingui/core/macro";
import { Text } from "../../components/text";
import { cn } from "../../lib/utils";
import { Button } from "../../ui/button";

export const VIEWS_LOAD_ERROR_MESSAGE = msg`Could not load views`;

/** Shows on a saved-view entry that a newer app version wrote. The tabs
 *  row and the switcher popover share it. */
export const INVALID_VIEW_REASON = msg`Reload the page to open this view.`;

/**
 * Inline "Couldn't load views" message + ghost Retry shared by the
 * view tabs row and the view-switcher popover. The caller owns the
 * surrounding layout via `className`.
 */
export function ViewsLoadError({
	onRetry,
	className,
}: {
	onRetry: (() => void) | undefined;
	className?: string;
}) {
	return (
		<div
			role="alert"
			data-slot="views-load-error"
			className={cn("flex items-center gap-1", className)}
		>
			<Text as="span" size="caption" tone="muted">
				{i18n._(VIEWS_LOAD_ERROR_MESSAGE)}
			</Text>
			{onRetry && (
				<Button
					type="button"
					variant="ghost"
					size="xs"
					onClick={onRetry}
					className="text-muted-foreground hover:text-foreground"
				>
					{t`Retry`}
				</Button>
			)}
		</div>
	);
}
