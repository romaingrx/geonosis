import type { MapDifference } from "@geonosis/logic/maps";

/** How a difference in the code compares with the plan. */
export type Match = "same" | "unplanned" | "missing";

export interface ComparedDifference {
	/** The same for two differences that say the same. */
	key: string;
	difference: MapDifference;
	match: Match;
}

const keyOf = (difference: MapDifference) => JSON.stringify(difference);

/** What the code does to the map, then what was planned and is not there. */
export function comparePlan(
	planned: ReadonlyArray<MapDifference>,
	found: ReadonlyArray<MapDifference>,
): ComparedDifference[] {
	const plannedKeys = new Set(planned.map((one) => keyOf(one)));
	const foundKeys = new Set(found.map((one) => keyOf(one)));
	const inCode = found.map((difference): ComparedDifference => {
		const key = keyOf(difference);
		return {
			key,
			difference,
			match: plannedKeys.has(key) ? "same" : "unplanned",
		};
	});
	const missing = planned
		.map((difference): ComparedDifference => ({
			key: keyOf(difference),
			difference,
			match: "missing",
		}))
		.filter(({ key }) => !foundKeys.has(key));
	return [...inCode, ...missing];
}
