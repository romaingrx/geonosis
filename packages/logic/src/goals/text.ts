import type { Criterion, Goal, GoalText } from "@geonosis/api/types";

/** The words that new ones follow. A new goal follows nothing. */
export interface GoalBase {
	edit: number;
	criteria: readonly Criterion[];
}

export const NOTHING_BEFORE: GoalBase = { edit: 0, criteria: [] };

export const goalBase = ({ edit, text }: Goal): GoalBase => ({
	edit,
	criteria: text.criteria,
});

/** The words of a criterion. Without an id it is new. */
export interface CriterionWords extends Pick<Criterion, "text" | "check"> {
	id: string | null;
}

const sameWords = (
	a: Pick<Criterion, "text" | "check">,
	b: Pick<Criterion, "text" | "check">,
): boolean => a.text === b.text && a.check === b.check;

/** Other words count as another meaning, which takes the number of the edit
 *  that makes it. The server refuses any other revision. */
export function reviseCriteria(
	rows: readonly CriterionWords[],
	{ edit, criteria }: GoalBase,
): Criterion[] {
	let highest = Math.max(
		0,
		...[...criteria, ...rows]
			.map(({ id }) => Number(id))
			.filter((id) => Number.isSafeInteger(id)),
	);
	return rows.map(({ id, text, check }) => {
		const before = criteria.find((one) => one.id === id);
		return before !== undefined && sameWords(before, { text, check })
			? before
			: {
					id: id ?? String((highest += 1)),
					revision: edit + 1,
					text,
					check,
				};
	});
}

/** Names what a yes covers, exactly as `version` in `crates/api/src/goals.rs`. */
export function goalVersion({
	outcome,
	interface: promised,
	criteria,
}: GoalText): string {
	const meanings = criteria
		.map(({ id, revision }) => [id, revision] as const)
		.toSorted(([a], [b]) => (a < b ? -1 : 1));
	return JSON.stringify([outcome, promised, meanings]);
}

/** Whether core asks for a yes again once `text` is the newest version. */
export function needsNewYes(goal: Goal, text: GoalText): boolean {
	const version = goalVersion(text);
	return (
		version !== goalVersion(goal.text) &&
		goal.approved.every((approved) => approved.version !== version)
	);
}

export type CriterionDifference =
	| { kind: "new" | "same"; id: string; after: Criterion }
	| { kind: "gone"; id: string; before: Criterion }
	| { kind: "changed"; id: string; before: Criterion; after: Criterion };

/** In the order of `after`, then those that are gone. */
export function compareCriteria(
	before: readonly Criterion[],
	after: readonly Criterion[],
): CriterionDifference[] {
	const gone = before.filter(({ id }) => after.every((one) => one.id !== id));
	return [
		...after.map((one): CriterionDifference => {
			const { id } = one;
			const old = before.find((other) => other.id === id);
			if (old === undefined) return { kind: "new", id, after: one };
			return sameWords(old, one)
				? { kind: "same", id, after: one }
				: { kind: "changed", id, before: old, after: one };
		}),
		...gone.map((one): CriterionDifference => ({
			kind: "gone",
			id: one.id,
			before: one,
		})),
	];
}
