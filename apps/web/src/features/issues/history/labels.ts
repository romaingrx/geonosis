import type {
	Cause,
	IssuePlan,
	Job,
	Outcome,
	Topic,
} from "@geonosis/logic/issues";
import type { StatusStage } from "@geonosis/ui/components/status";
import type { MessageDescriptor } from "@lingui/core";
import { msg } from "@lingui/core/macro";

type Labels<Key extends string> = Readonly<Record<Key, MessageDescriptor>>;

export const JOBS: Labels<Job> = {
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

export const CAUSES: Labels<Cause> = {
	lost: msg`its pod is gone`,
	timed_out: msg`it took too long`,
	refused: msg`it was refused`,
	unusable: msg`its result cannot be used`,
};

/** What a person says yes or no to. A question has its own words. */
export const APPROVALS: Labels<Exclude<Topic, "question">> = {
	goal: msg`the goal`,
	map_change: msg`the change of the map`,
	merge: msg`the merge`,
	access: msg`the access`,
	pause: msg`the pause`,
	trust: msg`merges without a person`,
};

export const PLAN_FIELDS: Labels<keyof IssuePlan> = {
	goal: msg`Goal`,
	covers: msg`Covers`,
	repos: msg`Repos`,
	map_change: msg`Map`,
	blocked_by: msg`Waits for`,
};
