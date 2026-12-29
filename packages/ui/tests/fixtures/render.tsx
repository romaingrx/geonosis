import { TooltipProvider } from "@geonosis/ui/tooltip";
import { render } from "@testing-library/react";
import type { ReactElement } from "react";

/**
 * Render under the `TooltipProvider` every tooltip-bearing primitive needs.
 * The tests read the tooltip, not its open delay, so the delay is 0.
 */
export function renderWithTooltip(ui: ReactElement) {
	return render(<TooltipProvider delay={0}>{ui}</TooltipProvider>);
}
