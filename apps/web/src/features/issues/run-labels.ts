import type { Job, Outcome } from "@geonosis/logic/issues";
import type { StatusStage } from "@geonosis/ui/components/status";
import type { MessageDescriptor } from "@lingui/core";
import { msg } from "@lingui/core/macro";

export const JOBS: Readonly<Record<Job, MessageDescriptor>> = {
	plan: msg`Plan`,
	write_checks: msg`Write checks`,
	try_checks: msg`Try checks`,
	build: msg`Build`,
	check: msg`Check`,
	compare: msg`Compare maps`,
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
	broken: { label: msg`Broken`, stage: "cancelled" },
	stopped: { label: msg`Stopped`, stage: "pending" },
};

const HARNESSES: Readonly<Record<string, string>> = {
	// oxlint-disable-next-line lingui/no-unlocalized-strings -- a name, the same in every language.
	"claude-code": "Claude Code",
};

/** The name that people know. A profile can name any harness. */
export const harnessName = (harness: string): string =>
	HARNESSES[harness] ?? harness;
