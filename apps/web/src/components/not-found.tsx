import { EmptyState } from "@geonosis/ui/patterns/empty-state";
import { useLingui } from "@lingui/react/macro";
import { type ProblemFrame, ProblemPage } from "./problem-frame";

export function NotFound({ frame: Frame = ProblemPage }: ProblemFrame) {
	const { t } = useLingui();
	const title = t`Page not found`;
	return (
		<Frame title={title}>
			<EmptyState title={title} description={t`Nothing is at this address.`} />
		</Frame>
	);
}
