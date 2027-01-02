import { PendingPage } from "../../../components/pending-page";
import { CodeSkeleton } from "./code-skeleton";

/** In the place of a page with code until it is loaded. */
export const CodePending = () => (
	<PendingPage width="fill">
		<CodeSkeleton />
	</PendingPage>
);
