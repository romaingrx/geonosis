import { isNetworkError, toDisplayableError } from "@geonosis/logic/errors";
import { QueryError } from "@geonosis/ui/patterns/query-error";
import { useLingui } from "@lingui/react/macro";
import { type ErrorComponentProps, useRouter } from "@tanstack/react-router";
import { Page } from "./page";

/** The page of a route whose loader failed. */
export function LoadError({ error }: ErrorComponentProps) {
	const router = useRouter();
	const { t } = useLingui();
	// The default text warns about an unsaved change, and a page load has none.
	const overrides = (failure: unknown) =>
		isNetworkError(failure)
			? { description: t`Check your connection, then try again.` }
			: null;
	const display = toDisplayableError(error, { overrides });
	return (
		<Page root="issues" title={display.title}>
			<QueryError error={display} onRetry={() => void router.invalidate()} />
		</Page>
	);
}
