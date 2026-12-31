import type { Cause, IssuePlan, Topic } from "@geonosis/logic/issues";
import type { MessageDescriptor } from "@lingui/core";
import { msg } from "@lingui/core/macro";

type Labels<Key extends string> = Readonly<Record<Key, MessageDescriptor>>;

export const CAUSES: Labels<Cause> = {
	lost: msg`its pod is gone`,
	timed_out: msg`it took too long`,
	refused: msg`it was refused`,
	unusable: msg`its result cannot be used`,
	broke_off: msg`it broke off`,
};

/** What a person says yes or no to. Null for a question with options of its own. */
export const APPROVALS: Readonly<Record<Topic, MessageDescriptor | null>> = {
	goal: msg`the goal`,
	map_change: msg`the change of the map`,
	merge: msg`the merge`,
	access: msg`the access`,
	question: null,
	failed_check: null,
	pause: msg`the pause`,
	trust: msg`merges without a person`,
};

export const PLAN_FIELDS: Labels<keyof IssuePlan> = {
	covers: msg`Covers`,
	repos: msg`Repos`,
	map_change: msg`Map`,
	blocked_by: msg`Waits for`,
};
