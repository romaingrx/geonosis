import { EmptyState } from "@geonosis/ui/patterns/empty-state";
import { useLingui } from "@lingui/react/macro";
import { Page } from "./page";

export function NotFound() {
	const { t } = useLingui();
	return (
		<Page>
			<EmptyState
				title={t`Page not found`}
				description={t`Nothing is at this address.`}
			/>
		</Page>
	);
}
