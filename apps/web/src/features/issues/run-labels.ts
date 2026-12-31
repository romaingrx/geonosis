import type { Job, Outcome } from "@geonosis/logic/issues";
import type { StatusStage } from "@geonosis/ui/components/status";
import type { MessageDescriptor } from "@lingui/core";
import { msg } from "@lingui/core/macro";

export const JOBS: Readonly<Record<Job, MessageDescriptor>> = {
	plan: msg`Plan`,
	write_checks: msg`Write checks`,
	try_checks: msg`Try checks`,
	try_access: msg`Try access`,
	build: msg`Build`,
	check: msg`Check`,
	judge: msg`Judge`,
	review: msg`Review`,
	combine: msg`Combine`,
	land: msg`Land`,
	live_check: msg`Live check`,
};

export const OUTCOMES: Readonly<
	Record<Outcome, { label: MessageDescriptor; stage: StatusStage }>
> = {
	passed: { label: msg`Passed`, stage: "done" },
	failed: { label: msg`Failed`, stage: "cancelled" },
	wrong_check: { label: msg`Wrong check`, stage: "cancelled" },
	needs_answer: { label: msg`Needs an answer`, stage: "pending" },
	broken: { label: msg`Broken`, stage: "cancelled" },
	stopped: { label: msg`Stopped`, stage: "pending" },
};
