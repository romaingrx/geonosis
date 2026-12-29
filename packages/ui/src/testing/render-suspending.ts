import { act, type RenderResult, render } from "@testing-library/react";
import type { ReactNode } from "react";
import { vi } from "vitest";

/**
 * Renders a component that loads a part of its code. React goes on with a
 * render that suspends only in an `act` that waits. The part can arrive
 * later, so look for it with `findBy` or `waitFor`.
 */
export function renderSuspending(ui: ReactNode): Promise<RenderResult> {
	return act(async () => {
		await vi.dynamicImportSettled();
		return render(ui);
	});
}
