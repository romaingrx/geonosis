import { toDisplayableError } from "@geonosis/logic/errors";
import { QueryError } from "@geonosis/ui/patterns/query-error";
import { type ErrorComponentProps, useRouter } from "@tanstack/react-router";
import { Page } from "./page";

/** The page of a route whose loader failed. */
export function LoadError({ error }: ErrorComponentProps) {
	const router = useRouter();
	return (
		<Page>
			<QueryError
				error={toDisplayableError(error)}
				onRetry={() => void router.invalidate()}
			/>
		</Page>
	);
}
