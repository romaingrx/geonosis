import { PartialListNote } from "@geonosis/ui/patterns/partial-list-note";
import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";

describe("PartialListNote", () => {
	it("stays empty when the page holds every record", () => {
		const { container } = render(<PartialListNote shown={3} total={3} />);

		expect(container).toBeEmptyDOMElement();
	});
});
