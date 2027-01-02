import { QueryError } from "@geonosis/ui/patterns/query-error";
import { type ErrorComponentProps, useRouter } from "@tanstack/react-router";
import { loadErrorDisplay } from "./load-error-display";
import { Page } from "./page";
import type { ProblemFrame } from "./problem-frame";

/** The page of a route whose loader failed. */
export function LoadError({
	error,
	frame: Frame = Page,
}: Pick<ErrorComponentProps, "error"> & ProblemFrame) {
	const router = useRouter();
	const display = loadErrorDisplay(error);
	return (
		<Frame title={display.title}>
			<QueryError error={display} onRetry={() => void router.invalidate()} />
		</Frame>
	);
}
