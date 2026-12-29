import { EmptyState } from "@geonosis/ui/patterns/empty-state";
import { useLingui } from "@lingui/react/macro";
import { Page } from "./page";

export function NotFound() {
	const { t } = useLingui();
	const title = t`Page not found`;
	return (
		<Page root="issues" title={title}>
			<EmptyState title={title} description={t`Nothing is at this address.`} />
		</Page>
	);
}
