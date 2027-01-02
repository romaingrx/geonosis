import type { Cause, IssuePlan, Setback, Topic } from "@geonosis/logic/issues";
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

/** Why an issue went back to its builder. */
export const SETBACKS: Labels<Setback["kind"]> = {
	build: msg`the build gave up`,
	review: msg`a reviewer refused the change`,
	required_checks: msg`required checks of the repo failed`,
	map: msg`the map is not true for the code`,
	hidden_checks: msg`the hidden checks failed`,
	live_check: msg`it did not work in the running product`,
	conflict: msg`it does not fit together with main`,
	same_map: msg`the planned change of the map is missing`,
	refused: msg`a person refused the merge`,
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
