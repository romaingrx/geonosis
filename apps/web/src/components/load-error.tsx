import { QueryError } from "@geonosis/ui/patterns/query-error";
import { type ErrorComponentProps, useRouter } from "@tanstack/react-router";
import { loadErrorDisplay } from "./load-error-display";
import { Page } from "./page";

/** The page of a route whose loader failed. */
export function LoadError({ error }: ErrorComponentProps) {
	const router = useRouter();
	const display = loadErrorDisplay(error);
	return (
		<Page title={display.title}>
			<QueryError error={display} onRetry={() => void router.invalidate()} />
		</Page>
	);
}
