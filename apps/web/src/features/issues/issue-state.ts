import type { IssueState } from "@geonosis/logic/issues";
import type { StatusStage } from "@geonosis/ui/components/status";
import type { MessageDescriptor } from "@lingui/core";
import { msg } from "@lingui/core/macro";

/** How each state shows in the app. */
export const ISSUE_STATES: Record<
	IssueState,
	{ label: MessageDescriptor; stage: StatusStage }
> = {
	plan: { label: msg`Plan`, stage: "active" },
	build: { label: msg`Build`, stage: "active" },
	prove: { label: msg`Prove`, stage: "active" },
	ship: { label: msg`Ship`, stage: "active" },
	// An issue can also close without a change.
	closed: { label: msg`Closed`, stage: "ended" },
};
