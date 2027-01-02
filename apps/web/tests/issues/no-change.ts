import type { ChangeDetails } from "@geonosis/logic/issues";
import { makeDescription } from "@geonosis/logic/testing";

export const NO_CHANGE: ChangeDetails = {
	goal: null,
	covers: [],
	planned_map: [],
	proof: null,
	proof_kind: "hidden_checks",
	decisions: [],
	runs: [],
	comments: [],
	setup: null,
	description: makeDescription(),
};
