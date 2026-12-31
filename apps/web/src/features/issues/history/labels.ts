import type { Cause, IssuePlan, Topic } from "@geonosis/logic/issues";
import type { MessageDescriptor } from "@lingui/core";
import { msg } from "@lingui/core/macro";

type Labels<Key extends string> = Readonly<Record<Key, MessageDescriptor>>;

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
