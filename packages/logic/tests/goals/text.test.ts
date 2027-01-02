import {
	compareCriteria,
	type Goal,
	goalBase,
	goalTextFields,
	type GoalTextFields,
	goalTextSchema,
	needsNewYes,
} from "@geonosis/logic/goals";
import { makeGoal } from "@geonosis/logic/testing";
import { describe, expect, it } from "vitest";
import { goalVersion } from "../../src/goals/text";

const GOAL = makeGoal({ edit: 4 });

/** What a person saves after `change`. */
function edited(change: (fields: GoalTextFields) => void, goal: Goal = GOAL) {
	const fields = goalTextFields(goal.text);
	change(fields);
	return goalTextSchema(goalBase(goal)).parse(fields);
}

describe("the words that a person saves", () => {
	it("are the same when nothing changed", () => {
		expect(edited(() => undefined)).toEqual(GOAL.text);
	});

	it("give another meaning the number of the new version", () => {
		const { criteria } = edited((fields) => {
			fields.criteria[1] = { criterion: "2", text: "It warns", check: "Look" };
		});
		expect(criteria.map(({ id, revision }) => [id, revision])).toEqual([
			["1", 1],
			["2", 5],
		]);
	});

	it("give each added criterion an id that nothing else has", () => {
		const { criteria } = edited((fields) => {
			const row = { criterion: null, text: "More", check: "Look" };
			fields.criteria = [
				row,
				// An older version had it, and the newest one does not.
				{ criterion: "7", text: "Old", check: "Look" },
				row,
			];
		});
		expect(criteria.map(({ id, revision }) => [id, revision])).toEqual([
			["5.1", 5],
			["7", 5],
			["5.3", 5],
		]);
	});
});

it("gives no criterion the id of one that is gone", () => {
	const gone = edited((fields) => fields.criteria.pop());
	const added = edited(
		(fields) =>
			fields.criteria.push({ criterion: null, text: "b", check: "b" }),
		{ ...GOAL, edit: 5, text: gone },
	);
	expect(compareCriteria(GOAL.text.criteria, added.criteria)).toMatchObject([
		{ kind: "new", id: "6.2" },
		{ kind: "gone", id: "2" },
	]);
});

describe("goalVersion", () => {
	// The same literal is in `crates/api/tests/it/goals.rs`.
	it("is the version that the server gives", () => {
		expect(
			goalVersion({
				outcome: 'A "fold"\n— é',
				why: "Speed",
				horizon: "now",
				interface: "poggle build",
				criteria: [
					{ id: "2", revision: 3, text: "b", check: "b" },
					{ id: "10", revision: 1, text: "a", check: "a" },
				],
			}),
		).toBe('["A \\"fold\\"\\n— é","poggle build",[["10",1],["2",3]]]');
	});
});

const otherOutcome = (fields: GoalTextFields) => {
	fields.outcome = "Other";
};

describe("needsNewYes", () => {
	const cases: [string, boolean, (fields: GoalTextFields) => void][] = [
		["nothing", false, () => undefined],
		["the reason", false, (fields) => (fields.why = "Other")],
		["the roadmap", false, (fields) => (fields.horizon = "later")],
		[
			"the order of the criteria",
			false,
			(fields) => (fields.criteria = fields.criteria.toReversed()),
		],
		["the outcome", true, otherOutcome],
		["the interface", true, (fields) => (fields.interface = null)],
		[
			"the text of a criterion",
			true,
			(fields) => (fields.criteria[0] = { ...EMPTY, criterion: "1" }),
		],
		["a new criterion", true, (fields) => fields.criteria.push(EMPTY)],
		["a criterion that is gone", true, (fields) => fields.criteria.pop()],
	];
	const EMPTY = { criterion: null, text: "Other", check: "Look" };

	it.each(cases)("for a change of %s: %s", (_, expected, change) => {
		expect(needsNewYes(GOAL, edited(change))).toBe(expected);
	});

	it("counts an earlier yes to the same words", () => {
		const approved = [{ edit: 2, version: goalVersion(edited(otherOutcome)) }];
		const goal = { ...GOAL, approved };
		expect(needsNewYes(goal, edited(otherOutcome, goal))).toBe(false);
	});
});

const one = (id: string, text: string) => ({
	id,
	revision: 1,
	text,
	check: "Look",
});

describe("compareCriteria", () => {
	it("finds the new, the changed and the gone ones", () => {
		const found = compareCriteria(
			[one("1", "a"), one("2", "b"), one("3", "c")],
			[one("4", "d"), one("3", "c"), one("2", "B")],
		);
		expect(found.map(({ id, kind }) => [id, kind])).toEqual([
			["4", "new"],
			["2", "changed"],
			["1", "gone"],
		]);
	});
});
