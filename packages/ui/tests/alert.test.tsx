import {
	Alert,
	AlertAction,
	AlertDescription,
	AlertTitle,
} from "@geonosis/ui/alert";
import { Button } from "@geonosis/ui/button";
import { WarningIcon } from "@geonosis/ui/icons";
import { expectNoAxeViolations } from "@geonosis/ui/testing/axe";
import { render } from "@testing-library/react";
import { describe, it } from "vitest";

describe("Alert", () => {
	it("has no axe violations with an icon, a description, and an action", async () => {
		const { container } = render(
			<Alert variant="warning">
				<WarningIcon />
				<AlertTitle>Sync paused</AlertTitle>
				<AlertDescription>
					The calendar stopped syncing an hour ago.
				</AlertDescription>
				<AlertAction>
					<Button size="sm">Retry</Button>
				</AlertAction>
			</Alert>,
		);
		await expectNoAxeViolations(container);
	});
});
