import { RecordStepper } from "@geonosis/ui/components/record-stepper";
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

describe("<RecordStepper>", () => {
	it("reads the position in full and shows the two step buttons", () => {
		render(
			<RecordStepper
				position={7}
				total={245}
				previous={<button type="button">Previous</button>}
				next={<button type="button">Next</button>}
			/>,
		);

		expect(screen.getByText("Record 7 of 245")).toBeInTheDocument();
		expect(
			screen.getAllByRole("button").map((button) => button.textContent),
		).toEqual(["Previous", "Next"]);
	});
});
