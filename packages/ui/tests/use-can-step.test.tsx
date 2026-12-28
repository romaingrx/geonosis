import {
	createHighlightStore,
	useCanStep,
	useHighlightCursor,
} from "@geonosis/ui/data-table";
import { render, screen } from "@testing-library/react";
import { useState } from "react";
import { describe, expect, it, onTestFinished, vi } from "vitest";

function Probe({ from, label }: { from: string; label: string }) {
	const [store] = useState(createHighlightStore);
	const cursor = useHighlightCursor(store);
	const canStep = useCanStep(cursor, from);
	const { containerRef } = cursor;
	return (
		<div ref={containerRef} aria-label={label}>
			<div data-row-id="a" />
			<div data-row-id="b" />
			<output>{`previous: ${String(canStep.previous)}, next: ${String(canStep.next)}`}</output>
		</div>
	);
}

describe("useCanStep", () => {
	it("reads the steps from the rendered items", () => {
		const { rerender } = render(<Probe from="a" label="list" />);
		expect(screen.getByRole("status")).toHaveTextContent(
			"previous: false, next: true",
		);

		rerender(<Probe from="b" label="list" />);

		expect(screen.getByRole("status")).toHaveTextContent(
			"previous: true, next: false",
		);
	});

	it("observes the list once while the list renders again", () => {
		const observe = vi.spyOn(MutationObserver.prototype, "observe");
		onTestFinished(() => observe.mockRestore());
		const { rerender } = render(<Probe from="a" label="first" />);

		rerender(<Probe from="a" label="second" />);
		rerender(<Probe from="a" label="third" />);

		expect(observe).toHaveBeenCalledTimes(1);
	});
});
