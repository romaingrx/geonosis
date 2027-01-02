import { onTestFinished, vi } from "vitest";

/** Gives each element a size until the test ends, because jsdom gives none.
 *  A list that only draws what fits stays empty without one. */
export function giveElementsSize(width = 800, height = 800): void {
	const mocks = [
		vi.spyOn(Element.prototype, "clientHeight", "get").mockReturnValue(height),
		vi
			.spyOn(Element.prototype, "getBoundingClientRect")
			.mockReturnValue(new DOMRect(0, 0, width, height)),
	];
	onTestFinished(() => {
		for (const mock of mocks) mock.mockRestore();
	});
}
