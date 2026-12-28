import { t } from "@lingui/core/macro";
import { textVariants } from "../../lib/typography";
import { cn } from "../../lib/utils";
import { Alert, AlertDescription, AlertTitle } from "../../ui/alert";

/**
 * The rendered part of a translated error. Structurally the
 * `DisplayableError` that `@geonosis/logic/errors` produces, minus its
 * diagnostic `detail` — this package must not import the logic layer,
 * and a caller passes the whole object.
 */
export interface QueryErrorDisplay {
	title: string;
	description?: string;
	severity: "error" | "warning" | "info";
	/** Whether the same request can succeed on a retry. */
	retryable: boolean;
}

interface QueryErrorProps {
	error: QueryErrorDisplay;
	/** Called when the user clicks "Retry". The button shows only for a
	 *  retryable error. */
	onRetry?: () => void;
	className?: string;
}

const SEVERITY_VARIANT = {
	error: "destructive",
	warning: "default",
	info: "default",
} as const;

/**
 * Failed-load placeholder for a query. The caller translates the thrown
 * error with `toDisplayableError` and passes the result, so the copy and
 * the severity of a network drop, a 403, and a 500 are decided once in
 * the logic layer instead of per surface. That translation also decides
 * whether a retry can succeed, so a 404 or a 403 offers no "Retry".
 */
function QueryError({ error, onRetry, className }: QueryErrorProps) {
	const retry = error.retryable ? onRetry : undefined;
	return (
		<Alert variant={SEVERITY_VARIANT[error.severity]} className={cn(className)}>
			<AlertTitle>{error.title}</AlertTitle>
			{(Boolean(error.description) || retry) && (
				<AlertDescription className="flex items-center justify-between gap-4">
					<span>{error.description}</span>
					{retry && (
						<button
							type="button"
							onClick={retry}
							className={cn(
								textVariants({ size: "inherit", weight: "medium" }),
								"shrink-0 underline",
							)}
						>
							{t`Retry`}
						</button>
					)}
				</AlertDescription>
			)}
		</Alert>
	);
}

export { QueryError };
