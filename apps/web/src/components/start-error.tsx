import { QueryError } from "@geonosis/ui/patterns/query-error";
import { useLingui } from "@lingui/react/macro";
import { type ErrorComponentProps, useRouter } from "@tanstack/react-router";
import { loadErrorDisplay } from "./load-error-display";
import { StartPage } from "./start-page";

/** Nobody knows yet who is signed in, so there is no frame. */
export function StartError({ error }: ErrorComponentProps) {
	const router = useRouter();
	const { t } = useLingui();
	return (
		<StartPage title={t`Geonosis did not open`}>
			<QueryError
				error={loadErrorDisplay(error)}
				onRetry={() => void router.invalidate()}
			/>
		</StartPage>
	);
}
