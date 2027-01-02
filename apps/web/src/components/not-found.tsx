import { EmptyState } from "@geonosis/ui/patterns/empty-state";
import { useLingui } from "@lingui/react/macro";
import { Page } from "./page";
import type { ProblemFrame } from "./problem-frame";

export function NotFound({ frame: Frame = Page }: ProblemFrame) {
	const { t } = useLingui();
	const title = t`Page not found`;
	return (
		<Frame title={title}>
			<EmptyState title={title} description={t`Nothing is at this address.`} />
		</Frame>
	);
}
