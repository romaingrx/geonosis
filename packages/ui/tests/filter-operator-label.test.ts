import {
	FilterError,
	UnknownFilterOperatorError,
	filterOperatorLabel,
} from "@geonosis/ui/data-table/filters";
import { describe, expect, it } from "vitest";

// "contains" belongs to the text kind, never to multiOption.
const call = () => filterOperatorLabel("multiOption", "contains");

describe("filterOperatorLabel", () => {
	it("returns the catalog label for a registered operator", () => {
		expect(filterOperatorLabel("multiOption", "isAnyOf")).toBe("is any of");
	});

	it("throws UnknownFilterOperatorError when the operator is not in the kind's catalog", () => {
		expect(call).toThrow(UnknownFilterOperatorError);
		expect(call).toThrow(FilterError);
		expect(call).toThrow(
			/Operator "contains" is not registered for filter kind "multiOption"/,
		);
	});
});
