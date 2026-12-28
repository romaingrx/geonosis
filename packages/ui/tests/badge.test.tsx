import { Badge } from "@geonosis/ui/badge";
import { expectNoAxeViolations } from "@geonosis/ui/testing/axe";
import { render } from "@testing-library/react";
import { describe, it } from "vitest";

describe("Badge", () => {
	it("has no axe violations in each tone", async () => {
		const { container } = render(
			<>
				<Badge>Draft</Badge>
				<Badge variant="destructive">Overdue</Badge>
				<Badge variant="muted">Archived</Badge>
			</>,
		);
		await expectNoAxeViolations(container);
	});
});
