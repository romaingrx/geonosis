import { type NewGoalFields, newGoalSchema } from "@geonosis/logic/goals";
import { describe, expect, it } from "vitest";

const FIELDS: NewGoalFields = {
	product: "poggle",
	outcome: "Constants are folded",
	why: "Speed",
	interface: null,
	horizon: "now",
	criteria: [
		{ criterion: null, text: "It folds", check: "Run it" },
		{ criterion: null, text: "It keeps errors", check: "Read a trace" },
	],
	opensIssue: true,
};

describe("newGoalSchema", () => {
	it("gives each criterion an id of its own and the first revision", () => {
		expect(newGoalSchema.parse(FIELDS)).toEqual({
			opensIssue: true,
			goal: {
				product: "poggle",
				text: {
					outcome: "Constants are folded",
					why: "Speed",
					interface: "",
					horizon: "now",
					criteria: [
						{ id: "1.1", revision: 1, text: "It folds", check: "Run it" },
						{
							id: "1.2",
							revision: 1,
							text: "It keeps errors",
							check: "Read a trace",
						},
					],
				},
			},
		});
	});

	it.each(["product", "outcome", "why", "horizon"] as const)(
		"needs the field %s",
		(field) => {
			const { error } = newGoalSchema.safeParse({ ...FIELDS, [field]: null });
			expect(error?.issues.map(({ path }) => path)).toEqual([[field]]);
		},
	);

	it("needs one criterion", () => {
		expect(newGoalSchema.safeParse({ ...FIELDS, criteria: [] }).success).toBe(
			false,
		);
	});
});
