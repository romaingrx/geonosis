import { useLingui } from "@lingui/react/macro";
import { Page } from "../../../components/page";
import { CodeSkeleton } from "./code-skeleton";

/** In the place of a page with code until it is loaded. */
export function CodePending() {
	const { t } = useLingui();
	const title = t`Loading`;
	return (
		<Page title={title} width="fill">
			<output className="sr-only">{title}</output>
			<CodeSkeleton />
		</Page>
	);
}
